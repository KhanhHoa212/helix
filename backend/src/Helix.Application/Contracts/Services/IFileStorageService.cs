namespace Helix.Application.Contracts.Services;

/// <summary>
/// Shared file storage abstraction (BR-40/41).
/// The database stores ONLY the returned storage key as file metadata —
/// never binary content, never long-lived public URLs.
/// Private files (e.g. student submissions) must be served via
/// <see cref="GetPresignedUrlAsync"/> AFTER the caller has verified
/// the current user is authorized (BR-06: read identity from server-side JWT).
/// </summary>
public interface IFileStorageService
{
    /// <summary>
    /// Uploads a file to object storage.
    /// </summary>
    /// <returns>
    /// The storage key (e.g. <c>uploads/2026/09/11/abc123_sample.pdf</c>).
    /// Persist this key in the owning module's table — not a public URL.
    /// </returns>
    Task<string> UploadFileAsync(Stream fileStream, string fileName, string contentType, CancellationToken cancellationToken = default);

    /// <summary>
    /// Proxies a download through the backend. Reserved for small internal files
    /// (e.g. CSV bulk-import parsing). End-user downloads should use
    /// <see cref="GetPresignedUrlAsync"/> so large files never buffer in backend RAM.
    /// Returns null when the object does not exist.
    /// </summary>
    Task<Stream?> DownloadFileAsync(string fileUrl, CancellationToken cancellationToken = default);

    /// <summary>
    /// Creates an independent object-storage copy and returns its new storage key.
    /// The copied object can be deleted without affecting the source object.
    /// </summary>
    Task<string> CopyFileAsync(
        string sourceFileUrl,
        string destinationFileName,
        CancellationToken cancellationToken = default);

    Task<bool> DeleteFileAsync(string fileUrl, CancellationToken cancellationToken = default);

    /// <summary>
    /// Generates a unique target storage key for an intended upload or copy.
    /// </summary>
    string GenerateStorageKey(string fileName);

    /// <summary>
    /// Uploads to a previously generated, durably journaled key. Used by material
    /// uploads so a lost storage response can still be reconciled safely.
    /// </summary>
    Task<string> UploadFileAtKeyAsync(Stream fileStream, string fileName, string contentType,
        string storageKey, CancellationToken cancellationToken = default);

    /// <summary>
    /// Mints a short-lived read URL for a private object.
    /// Default expiry is 15 minutes. The caller MUST authorize first.
    /// </summary>
    Task<string> GetPresignedUrlAsync(string fileUrlOrKey, TimeSpan? expiry = null, CancellationToken cancellationToken = default);

    /// <summary>Authorized direct browser download, with a signed attachment disposition. No backend buffering.</summary>
    Task<string> GetPresignedDownloadUrlAsync(string fileUrlOrKey, string filename, TimeSpan? expiry = null, CancellationToken cancellationToken = default);
}
