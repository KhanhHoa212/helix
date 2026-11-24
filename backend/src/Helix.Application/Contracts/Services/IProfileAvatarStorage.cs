namespace Helix.Application.Contracts.Services;

/// <summary>
/// Object storage for profile pictures. Avatars live under their own prefix
/// (<c>profile/avatar/</c>), separate from course/submission uploads, and the bucket stays private:
/// reads go through <see cref="IFileStorageService.GetPresignedUrlAsync"/>.
/// </summary>
public interface IProfileAvatarStorage
{
    /// <summary>Uploads an already-validated avatar at <paramref name="storageKey"/> (must start with <c>profile/avatar/</c>).</summary>
    Task UploadAvatarAsync(Stream content, string storageKey, string contentType, CancellationToken cancellationToken = default);
}
