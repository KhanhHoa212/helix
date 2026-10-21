using Helix.Application.Contracts.Services;
using Helix.Application.Features.Files.Queries.GetFileAccessUrl;
using Moq;

namespace Helix.UnitTests.Features.Files;

public class GetFileAccessUrlQueryTests
{
    private readonly Mock<IFileStorageService> _storageMock = new();
    private readonly GetFileAccessUrlQueryHandler _handler;
    private readonly GetFileAccessUrlQueryValidator _validator = new();

    public GetFileAccessUrlQueryTests()
    {
        _handler = new GetFileAccessUrlQueryHandler(_storageMock.Object);
    }

    [Fact]
    public void Validate_WithValidKey_Succeeds()
    {
        // Arrange
        var query = new GetFileAccessUrlQuery("uploads/2026/09/11/sample.pdf");

        // Act
        var result = _validator.Validate(query);

        // Assert
        Assert.True(result.IsValid);
    }

    [Fact]
    public void Validate_WhenStorageKeyIsEmpty_Fails()
    {
        // Arrange
        var query = new GetFileAccessUrlQuery("");

        // Act
        var result = _validator.Validate(query);

        // Assert
        Assert.False(result.IsValid);
    }

    [Fact]
    public void Validate_WhenExpiryOutOfRange_Fails()
    {
        // Arrange
        var query = new GetFileAccessUrlQuery("uploads/2026/09/11/sample.pdf", ExpiryMinutes: 0);

        // Act
        var result = _validator.Validate(query);

        // Assert
        Assert.False(result.IsValid);
    }

    [Fact]
    public async Task Handle_WithoutExpiry_DelegatesToServiceWithNullExpiry()
    {
        // Arrange
        const string key = "uploads/2026/09/11/sample.pdf";
        const string expectedUrl = "https://presigned.test/file.pdf?sig=abc";

        _storageMock
            .Setup(x => x.GetPresignedUrlAsync(key, null, It.IsAny<CancellationToken>()))
            .ReturnsAsync(expectedUrl);

        // Act
        var result = await _handler.Handle(new GetFileAccessUrlQuery(key), CancellationToken.None);

        // Assert
        Assert.Equal(expectedUrl, result);
    }

    [Fact]
    public async Task Handle_WithExpiry_ForwardsExpiryToService()
    {
        // Arrange
        const string key = "uploads/2026/09/11/sample.pdf";

        _storageMock
            .Setup(x => x.GetPresignedUrlAsync(
                key, It.Is<TimeSpan?>(t => t == TimeSpan.FromMinutes(30)), It.IsAny<CancellationToken>()))
            .ReturnsAsync("https://presigned.test/file.pdf?sig=xyz");

        // Act
        await _handler.Handle(new GetFileAccessUrlQuery(key, ExpiryMinutes: 30), CancellationToken.None);

        // Assert
        _storageMock.Verify(x => x.GetPresignedUrlAsync(
            key, It.Is<TimeSpan?>(t => t == TimeSpan.FromMinutes(30)), It.IsAny<CancellationToken>()), Times.Once);
    }
}
