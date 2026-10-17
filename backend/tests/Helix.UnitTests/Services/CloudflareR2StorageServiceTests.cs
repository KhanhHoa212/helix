using System.Net;
using System.Text;
using Amazon.S3;
using Amazon.S3.Model;
using Helix.Application.Common.Exceptions;
using Helix.Infrastructure.Options;
using Helix.Infrastructure.Services;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using Moq;

namespace Helix.UnitTests.Services;

public class CloudflareR2StorageServiceTests
{
    private readonly Mock<IAmazonS3> _s3ClientMock;
    private readonly Mock<ILogger<CloudflareR2StorageService>> _loggerMock;
    private readonly R2Options _options;
    private readonly CloudflareR2StorageService _service;

    public CloudflareR2StorageServiceTests()
    {
        _s3ClientMock = new Mock<IAmazonS3>();
        _loggerMock = new Mock<ILogger<CloudflareR2StorageService>>();
        _options = new R2Options
        {
            Endpoint = "https://test.r2.cloudflarestorage.com",
            BucketName = "helix-test-bucket",
            AccessKeyId = "test-access-key",
            SecretAccessKey = "test-secret-key"
        };

        var optionsWrapper = Options.Create(_options);
        _service = new CloudflareR2StorageService(_s3ClientMock.Object, optionsWrapper, _loggerMock.Object);
    }

    [Fact]
    public async Task UploadFileAsync_WithValidFile_ReturnsStorageKey()
    {
        // Arrange
        using var stream = new MemoryStream(Encoding.UTF8.GetBytes("test content"));
        const string fileName = "sample.pdf";
        const string contentType = "application/pdf";

        _s3ClientMock
            .Setup(x => x.PutObjectAsync(It.IsAny<PutObjectRequest>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new PutObjectResponse());

        // Act
        var result = await _service.UploadFileAsync(stream, fileName, contentType);

        // Assert
        Assert.NotNull(result);
        Assert.StartsWith("uploads/", result);
        Assert.EndsWith("_sample.pdf", result);
        Assert.DoesNotContain(_options.Endpoint, result);
        Assert.DoesNotContain(_options.BucketName, result);
        _s3ClientMock.Verify(x => x.PutObjectAsync(
            It.Is<PutObjectRequest>(r => r.BucketName == _options.BucketName && r.ContentType == contentType),
            It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task UploadFileAtKeyAsync_UsesJournaledKeyExactly()
    {
        using var stream = new MemoryStream([1, 2]);
        var key = _service.GenerateStorageKey("lesson.pdf");
        _s3ClientMock.Setup(x => x.PutObjectAsync(It.IsAny<PutObjectRequest>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new PutObjectResponse());

        var result = await _service.UploadFileAtKeyAsync(stream, "lesson.pdf", "application/pdf", key);

        Assert.Equal(key, result);
        _s3ClientMock.Verify(x => x.PutObjectAsync(It.Is<PutObjectRequest>(r => r.Key == key),
            It.IsAny<CancellationToken>()), Times.Once);
    }

    [Theory]
    [InlineData("https://example.com/file.pdf")]
    [InlineData("uploads/../file.pdf")]
    [InlineData("")]
    public async Task UploadFileAtKeyAsync_InvalidKey_RejectsBeforeStorage(string key)
    {
        using var stream = new MemoryStream([1]);

        await Assert.ThrowsAsync<ArgumentException>(() =>
            _service.UploadFileAtKeyAsync(stream, "lesson.pdf", "application/pdf", key));

        _s3ClientMock.VerifyNoOtherCalls();
    }

    [Fact]
    public async Task UploadFileAsync_WhenStreamIsNull_ThrowsArgumentNullException()
    {
        // Arrange
        Stream nullStream = null!;

        // Act & Assert
        await Assert.ThrowsAsync<ArgumentNullException>(() =>
            _service.UploadFileAsync(nullStream, "test.pdf", "application/pdf"));
    }

    [Fact]
    public async Task UploadFileAsync_WhenFileNameIsEmpty_ThrowsArgumentException()
    {
        // Arrange
        using var stream = new MemoryStream();

        // Act & Assert
        await Assert.ThrowsAsync<ArgumentException>(() =>
            _service.UploadFileAsync(stream, "", "application/pdf"));
    }

    [Fact]
    public async Task UploadFileAsync_WhenFileExceedsMaxSize_ThrowsValidationException()
    {
        // Arrange — BR-41 default limit is 10 MB.
        using var stream = new MemoryStream(new byte[11 * 1024 * 1024]);

        _s3ClientMock
            .Setup(x => x.PutObjectAsync(It.IsAny<PutObjectRequest>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new PutObjectResponse());

        // Act & Assert
        await Assert.ThrowsAsync<ValidationException>(() =>
            _service.UploadFileAsync(stream, "big.pdf", "application/pdf"));
        _s3ClientMock.Verify(x => x.PutObjectAsync(
            It.IsAny<PutObjectRequest>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task UploadFileAsync_WhenClientSendsFullPath_SanitizesSeparators()
    {
        // Arrange — legacy browsers may send C:\fakepath\name.pdf.
        using var stream = new MemoryStream(Encoding.UTF8.GetBytes("test content"));
        PutObjectRequest? captured = null;

        _s3ClientMock
            .Setup(x => x.PutObjectAsync(It.IsAny<PutObjectRequest>(), It.IsAny<CancellationToken>()))
            .Callback<PutObjectRequest, CancellationToken>((r, _) => captured = r)
            .ReturnsAsync(new PutObjectResponse());

        // Act
        var result = await _service.UploadFileAsync(stream, @"C:\fakepath\sample.pdf", "application/pdf");

        // Assert
        Assert.NotNull(captured);
        Assert.DoesNotContain(@"\", captured!.Key);
        Assert.EndsWith("_sample.pdf", result);
    }

    [Fact]
    public async Task DeleteFileAsync_WithLegacyPublicUrl_ExtractsKeyCorrectly()
    {
        // Arrange
        _options.PublicUrl = "https://cdn.helix.vn/files";
        const string legacyUrl = "https://cdn.helix.vn/files/uploads/2026/09/11/sample.pdf";

        _s3ClientMock
            .Setup(x => x.DeleteObjectAsync(It.IsAny<DeleteObjectRequest>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new DeleteObjectResponse());

        // Act
        var result = await _service.DeleteFileAsync(legacyUrl);

        // Assert
        Assert.True(result);
        _s3ClientMock.Verify(x => x.DeleteObjectAsync(
            It.Is<DeleteObjectRequest>(r => r.Key == "uploads/2026/09/11/sample.pdf"),
            It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public void Constructor_WhenOptionsIncomplete_ThrowsInvalidOperationException()
    {
        // Arrange
        var incomplete = Options.Create(new R2Options());
        var logger = Mock.Of<ILogger<CloudflareR2StorageService>>();

        // Act & Assert
        Assert.Throws<InvalidOperationException>(() =>
            new CloudflareR2StorageService(_s3ClientMock.Object, incomplete, logger));
    }

    [Fact]
    public async Task DownloadFileAsync_WhenFileExists_ReturnsMemoryStream()
    {
        // Arrange
        const string key = "uploads/2026/09/11/sample.pdf";
        var content = "dummy-file-data";
        var responseStream = new MemoryStream(Encoding.UTF8.GetBytes(content));

        var getObjectResponse = new GetObjectResponse
        {
            ResponseStream = responseStream
        };

        _s3ClientMock
            .Setup(x => x.GetObjectAsync(It.IsAny<GetObjectRequest>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(getObjectResponse);

        // Act
        var result = await _service.DownloadFileAsync(key);

        // Assert
        Assert.NotNull(result);
        using var reader = new StreamReader(result);
        var readContent = await reader.ReadToEndAsync();
        Assert.Equal(content, readContent);
    }

    [Fact]
    public async Task DownloadFileAsync_WhenFileNotFound_ReturnsNull()
    {
        // Arrange
        const string key = "uploads/2026/09/11/nonexistent.pdf";

        _s3ClientMock
            .Setup(x => x.GetObjectAsync(It.IsAny<GetObjectRequest>(), It.IsAny<CancellationToken>()))
            .ThrowsAsync(new AmazonS3Exception("Not Found") { StatusCode = HttpStatusCode.NotFound });

        // Act
        var result = await _service.DownloadFileAsync(key);

        // Assert
        Assert.Null(result);
    }

    [Fact]
    public async Task DeleteFileAsync_WithValidKey_CallsDeleteObjectAndReturnsTrue()
    {
        // Arrange
        const string key = "uploads/2026/09/11/sample.pdf";

        _s3ClientMock
            .Setup(x => x.DeleteObjectAsync(It.IsAny<DeleteObjectRequest>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new DeleteObjectResponse());

        // Act
        var result = await _service.DeleteFileAsync(key);

        // Assert
        Assert.True(result);
        _s3ClientMock.Verify(x => x.DeleteObjectAsync(
            It.Is<DeleteObjectRequest>(r => r.BucketName == _options.BucketName && r.Key == key),
            It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task GetPresignedUrlAsync_WithValidKey_ReturnsPresignedUrl()
    {
        // Arrange
        const string key = "uploads/2026/09/11/sample.pdf";
        const string expectedPresignedUrl = "https://test.r2.cloudflarestorage.com/helix-test-bucket/uploads/2026/09/11/sample.pdf?X-Amz-Signature=12345";

        _s3ClientMock
            .Setup(x => x.GetPreSignedURL(It.IsAny<GetPreSignedUrlRequest>()))
            .Returns(expectedPresignedUrl);

        // Act
        var result = await _service.GetPresignedUrlAsync(key, TimeSpan.FromMinutes(30));

        // Assert
        Assert.Equal(expectedPresignedUrl, result);
        _s3ClientMock.Verify(x => x.GetPreSignedURL(It.Is<GetPreSignedUrlRequest>(
            r => r.BucketName == _options.BucketName && r.Key == key && r.Verb == HttpVerb.GET)), Times.Once);
    }

    [Fact]
    public async Task GetPresignedUrlAsync_WithoutExpiry_UsesFifteenMinuteDefault()
    {
        // Arrange
        const string key = "uploads/2026/09/11/sample.pdf";
        GetPreSignedUrlRequest? captured = null;

        _s3ClientMock
            .Setup(x => x.GetPreSignedURL(It.IsAny<GetPreSignedUrlRequest>()))
            .Callback<GetPreSignedUrlRequest>(r => captured = r)
            .Returns("https://presigned.test/file.pdf");

        var before = DateTime.UtcNow;

        // Act
        await _service.GetPresignedUrlAsync(key);

        // Assert
        Assert.NotNull(captured);
        Assert.NotNull(captured!.Expires);
        var expected = before.AddMinutes(R2Options.DefaultPresignedUrlExpiryMinutes);
        Assert.InRange(captured.Expires.Value, expected.AddMinutes(-1), expected.AddMinutes(1));
    }

    [Fact]
    public async Task GetPresignedUrlAsync_WithEmptyKey_ThrowsArgumentException()
    {
        // Arrange
        const string emptyKey = "   ";

        // Act & Assert
        await Assert.ThrowsAsync<ArgumentException>(() =>
            _service.GetPresignedUrlAsync(emptyKey));
    }

    [Fact]
    public async Task GetPresignedDownloadUrlAsync_UnicodeFilename_SignsSafeAttachmentOverride()
    {
        GetPreSignedUrlRequest? captured = null;
        _s3ClientMock.Setup(x => x.GetPreSignedURL(It.IsAny<GetPreSignedUrlRequest>()))
            .Callback<GetPreSignedUrlRequest>(r => captured = r).Returns("https://signed.example/file");

        await _service.GetPresignedDownloadUrlAsync("uploads/file.pdf", "Tài liệu\r\n/\".pdf");

        Assert.NotNull(captured);
        Assert.Equal("uploads/file.pdf", captured.Key);
        Assert.Contains("attachment;", captured.ResponseHeaderOverrides.ContentDisposition);
        Assert.Contains("filename*=utf-8''", captured.ResponseHeaderOverrides.ContentDisposition);
        Assert.DoesNotContain("\r", captured.ResponseHeaderOverrides.ContentDisposition);
        Assert.DoesNotContain("\n", captured.ResponseHeaderOverrides.ContentDisposition);
    }

    [Fact]
    public async Task GetPresignedDownloadUrlAsync_EmptyFilename_RejectsBeforeSigning()
    {
        await Assert.ThrowsAsync<ArgumentException>(() => _service.GetPresignedDownloadUrlAsync("uploads/file.pdf", "\r\n"));
        _s3ClientMock.Verify(x => x.GetPreSignedURL(It.IsAny<GetPreSignedUrlRequest>()), Times.Never);
    }
}
