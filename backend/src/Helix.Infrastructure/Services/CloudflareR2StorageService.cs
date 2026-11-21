using Amazon.S3;
using Amazon.S3.Model;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Services;
using Helix.Infrastructure.Options;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using System.Net.Http.Headers;

namespace Helix.Infrastructure.Services;

/// <summary>
/// Cloudflare R2 implementation of <see cref="IFileStorageService"/> (S3-compatible API).
/// Buckets stay PRIVATE — every read goes through a short-lived presigned URL (BR-40/41, NFR Security).
/// </summary>
public class CloudflareR2StorageService : IFileStorageService, IExerciseSourceStorage, ICatalogDocumentStorage, IProfileAvatarStorage
{
    private const int MaxSafeFileNameLength = 100;

    private readonly IAmazonS3 _s3Client;
    private readonly R2Options _options;
    private readonly ILogger<CloudflareR2StorageService> _logger;

    public CloudflareR2StorageService(
        IAmazonS3 s3Client,
        IOptions<R2Options> options,
        ILogger<CloudflareR2StorageService> logger)
    {
        _s3Client = s3Client;
        _options = options.Value;
        _logger = logger;

        var missing = new List<string>();
        if (string.IsNullOrWhiteSpace(_options.AccessKeyId)) missing.Add(nameof(R2Options.AccessKeyId));
        if (string.IsNullOrWhiteSpace(_options.SecretAccessKey)) missing.Add(nameof(R2Options.SecretAccessKey));
        if (string.IsNullOrWhiteSpace(_options.Endpoint)) missing.Add(nameof(R2Options.Endpoint));
        if (string.IsNullOrWhiteSpace(_options.BucketName)) missing.Add(nameof(R2Options.BucketName));

        if (missing.Count > 0)
        {
            throw new InvalidOperationException(
                $"Cloudflare R2 storage is not configured. Missing: {string.Join(", ", missing)}. " +
                "Configure via backend/.env (see backend/.env.example).");
        }
    }

    public Task<string> UploadFileAsync(
        Stream fileStream,
        string fileName,
        string contentType,
        CancellationToken cancellationToken = default)
        => UploadCoreAsync(fileStream, fileName, contentType, _options.MaxFileSizeBytes, cancellationToken);

    public Task<string> UploadPdfAsync(Stream stream, CancellationToken cancellationToken)
        => UploadCoreAsync(stream, "exercise-source.pdf", "application/pdf",
            Helix.Application.Features.Exercises.ExerciseRules.MaxPdfBytes, cancellationToken);

    public Task<string> UploadWordAsync(Stream stream, CancellationToken cancellationToken)
        => UploadCoreAsync(stream, "exercise-source.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            Helix.Application.Features.Exercises.ExerciseRules.MaxPdfBytes, cancellationToken);

    public Task<string> UploadFileAtKeyAsync(Stream fileStream, string fileName, string contentType,
        string storageKey, CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(storageKey) || !storageKey.StartsWith("uploads/", StringComparison.Ordinal)
            || storageKey.Split('/').Any(segment => segment is "." or "..") || storageKey.Contains('\\'))
            throw new ArgumentException("Use a generated upload storage key.", nameof(storageKey));
        return UploadCoreAsync(fileStream, fileName, contentType, _options.MaxFileSizeBytes, cancellationToken, storageKey);
    }

    public Task UploadAvatarAsync(Stream content, string storageKey, string contentType,
        CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(storageKey)
            || !storageKey.StartsWith(Helix.Application.Features.Account.AccountAvatar.StoragePrefix, StringComparison.Ordinal)
            || storageKey.Split('/').Any(segment => segment is "." or "..") || storageKey.Contains('\\'))
            throw new ArgumentException("Use a generated avatar storage key.", nameof(storageKey));
        return UploadCoreAsync(content, Path.GetFileName(storageKey), contentType,
            Helix.Application.Features.Account.AccountAvatar.MaxBytes, cancellationToken, storageKey);
    }

    public Task<string> UploadDocumentAtKeyAsync(Stream stream,string name,string mediaType,string key,CancellationToken ct)
    {
        if(string.IsNullOrWhiteSpace(key) || !key.StartsWith("uploads/",StringComparison.Ordinal) ||
            key.Split('/').Any(segment=>segment is "." or "..") || key.Contains('\\'))
            throw new ArgumentException("Use a generated upload storage key.",nameof(key));
        return UploadCoreAsync(stream,name,mediaType,20*1024*1024,ct,key);
    }

    public Task<string> UploadLegacyWordAsync(Stream stream, CancellationToken cancellationToken)
        => UploadCoreAsync(stream, "exercise-source.doc", "application/msword",
            Helix.Application.Features.Exercises.ExerciseRules.MaxPdfBytes, cancellationToken);

    private async Task<string> UploadCoreAsync(Stream fileStream, string fileName, string contentType,
        long maxBytes, CancellationToken cancellationToken, string? storageKey = null)
    {
        ArgumentNullException.ThrowIfNull(fileStream);
        if (string.IsNullOrWhiteSpace(fileName))
        {
            throw new ArgumentException("File name cannot be empty.", nameof(fileName));
        }

        // Defense-in-depth size guard (BR-41). The Application-layer validator
        // rejects oversized files first with a friendly 400; this stops anything that slips through.
        if (!fileStream.CanSeek || fileStream.Length > maxBytes)
        {
            throw new ValidationException(
                "File",
                $"File must be seekable and at most {maxBytes / (1024 * 1024)} MB (BR-41).");
        }

        var key = storageKey ?? BuildStorageKey(fileName);

        var request = new PutObjectRequest
        {
            BucketName = _options.BucketName,
            Key = key,
            InputStream = fileStream,
            ContentType = string.IsNullOrWhiteSpace(contentType) ? "application/octet-stream" : contentType,
            DisablePayloadSigning = true, // Required by Cloudflare R2.
            AutoCloseStream = false // The caller owns the stream lifetime.
        };

        // Lets the SDK skip chunked encoding and size the request up-front.
        if (fileStream.CanSeek)
        {
            request.Headers.ContentLength = fileStream.Length;
        }

        _logger.LogInformation("Uploading {FileName} as {Key} to R2 bucket {Bucket}", fileName, key, _options.BucketName);
        await _s3Client.PutObjectAsync(request, cancellationToken);

        // Return the STORAGE KEY, not a public URL: buckets are private and
        // reads must go through GetPresignedUrlAsync after an authorization check.
        return key;
    }

    public async Task<Stream?> DownloadFileAsync(string fileUrl, CancellationToken cancellationToken = default)
    {
        var key = ExtractKey(fileUrl);
        if (string.IsNullOrWhiteSpace(key))
        {
            _logger.LogWarning("Invalid or empty file URL/key: {FileUrl}", fileUrl);
            return null;
        }

        var request = new GetObjectRequest
        {
            BucketName = _options.BucketName,
            Key = key
        };

        try
        {
            using var response = await _s3Client.GetObjectAsync(request, cancellationToken);
            var memoryStream = new MemoryStream();
            await response.ResponseStream.CopyToAsync(memoryStream, cancellationToken);
            memoryStream.Position = 0;
            return memoryStream;
        }
        catch (AmazonS3Exception ex) when (ex.StatusCode == System.Net.HttpStatusCode.NotFound)
        {
            _logger.LogWarning("File not found in R2: {Key}", key);
            return null;
        }
    }

    public async Task<string> CopyFileAsync(
        string sourceFileUrl,
        string destinationFileName,
        CancellationToken cancellationToken = default)
    {
        var sourceKey = ExtractKey(sourceFileUrl);
        if (string.IsNullOrWhiteSpace(sourceKey))
        {
            throw new ArgumentException("Source file URL/key cannot be empty.", nameof(sourceFileUrl));
        }

        if (string.IsNullOrWhiteSpace(destinationFileName))
        {
            throw new ArgumentException("Destination file name cannot be empty.", nameof(destinationFileName));
        }

        var destinationKey = destinationFileName.StartsWith("uploads/") ? destinationFileName : BuildStorageKey(destinationFileName);
        var request = new CopyObjectRequest
        {
            SourceBucket = _options.BucketName,
            SourceKey = sourceKey,
            DestinationBucket = _options.BucketName,
            DestinationKey = destinationKey
        };

        _logger.LogInformation(
            "Copying R2 object {SourceKey} to {DestinationKey} in bucket {Bucket}",
            sourceKey,
            destinationKey,
            _options.BucketName);
        await _s3Client.CopyObjectAsync(request, cancellationToken);
        return destinationKey;
    }

    public async Task<bool> DeleteFileAsync(string fileUrl, CancellationToken cancellationToken = default)
    {
        var key = ExtractKey(fileUrl);
        if (string.IsNullOrWhiteSpace(key))
        {
            return false;
        }

        var request = new DeleteObjectRequest
        {
            BucketName = _options.BucketName,
            Key = key
        };

        try
        {
            _logger.LogInformation("Deleting file with key {Key} from R2 bucket {Bucket}", key, _options.BucketName);
            await _s3Client.DeleteObjectAsync(request, cancellationToken);
            return true;
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Failed to delete file with key {Key} from R2 bucket {Bucket}", key, _options.BucketName);
            return false;
        }
    }

    public Task<string> GetPresignedUrlAsync(
        string fileUrlOrKey,
        TimeSpan? expiry = null,
        CancellationToken cancellationToken = default)
        => GetPresignedUrl(fileUrlOrKey, expiry, null);

    public Task<string> GetPresignedDownloadUrlAsync(string fileUrlOrKey, string filename,
        TimeSpan? expiry = null, CancellationToken cancellationToken = default)
    {
        var safeName = new string(filename.Where(c => !char.IsControl(c) && c is not '/' and not '\\' and not '"').ToArray());
        if (string.IsNullOrWhiteSpace(safeName)) throw new ArgumentException("Filename cannot be empty.", nameof(filename));
        var disposition = new ContentDispositionHeaderValue("attachment")
        {
            FileName = "download" + Path.GetExtension(safeName),
            FileNameStar = safeName
        };
        return GetPresignedUrl(fileUrlOrKey, expiry, disposition.ToString());
    }

    private Task<string> GetPresignedUrl(string fileUrlOrKey, TimeSpan? expiry, string? contentDisposition)
    {
        var key = ExtractKey(fileUrlOrKey);
        if (string.IsNullOrWhiteSpace(key))
        {
            throw new ArgumentException("File URL or key cannot be empty.", nameof(fileUrlOrKey));
        }

        // Private-by-default: short-lived read URL, caller must have authorized first.
        var effectiveExpiry = expiry ?? TimeSpan.FromMinutes(_options.PresignedUrlExpiryMinutes);
        var request = new GetPreSignedUrlRequest
        {
            BucketName = _options.BucketName,
            Key = key,
            Expires = DateTime.UtcNow.Add(effectiveExpiry),
            Verb = HttpVerb.GET
        };

        if (contentDisposition is not null)
            request.ResponseHeaderOverrides.ContentDisposition = contentDisposition;

        var url = _s3Client.GetPreSignedURL(request);
        return Task.FromResult(url);
    }

    public string GenerateStorageKey(string fileName) => BuildStorageKey(fileName);

    private static string BuildStorageKey(string fileName)
    {
        // Normalize separators first: some clients send a full path (e.g. C:\fakepath\x.pdf),
        // and '\' is a legal filename char on Linux — without this the key would embed backslashes.
        var leafName = fileName.Replace('\\', '/');
        leafName = leafName[(leafName.LastIndexOf('/') + 1)..];

        var extension = Path.GetExtension(leafName);
        var baseName = Path.GetFileNameWithoutExtension(leafName);
        var safeBaseName = string.Concat(baseName.Split(Path.GetInvalidFileNameChars())).Trim();

        if (string.IsNullOrWhiteSpace(safeBaseName))
        {
            safeBaseName = "file";
        }
        else if (safeBaseName.Length > MaxSafeFileNameLength)
        {
            safeBaseName = safeBaseName[..MaxSafeFileNameLength];
        }

        return $"uploads/{DateTime.UtcNow:yyyy/MM/dd}/{Guid.NewGuid():N}_{safeBaseName}{extension}";
    }

    private string ExtractKey(string fileUrlOrKey)
    {
        if (string.IsNullOrWhiteSpace(fileUrlOrKey))
        {
            return string.Empty;
        }

        var input = fileUrlOrKey.Trim();

        // Legacy full public URL (https://cdn.example.com/<path>/<key>): strip the base first.
        if (!string.IsNullOrWhiteSpace(_options.PublicUrl) &&
            input.StartsWith(_options.PublicUrl.TrimEnd('/'), StringComparison.OrdinalIgnoreCase))
        {
            input = input[_options.PublicUrl.TrimEnd('/').Length..].TrimStart('/');
            return Uri.UnescapeDataString(input);
        }

        if (Uri.TryCreate(input, UriKind.Absolute, out var uri))
        {
            // AbsolutePath excludes any presigned query string; unescape %XX sequences.
            var path = Uri.UnescapeDataString(uri.AbsolutePath).TrimStart('/');

            // If path begins with bucket name, strip it out
            if (!string.IsNullOrEmpty(_options.BucketName) &&
                path.StartsWith(_options.BucketName + "/", StringComparison.OrdinalIgnoreCase))
            {
                return path[(_options.BucketName.Length + 1)..];
            }

            return path;
        }

        return Uri.UnescapeDataString(input).TrimStart('/');
    }
}
