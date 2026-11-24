using System.Text.RegularExpressions;

namespace Helix.Application.Features.Account;

/// <summary>
/// Naming rules for uploaded profile pictures.
/// The object key is <c>profile/avatar/{random}.{ext}</c>; <c>users.avatar_url</c> stores the
/// app-relative URL <c>/api/account/avatars/{random}.{ext}</c>, which every existing DTO already
/// passes to <c>&lt;img src&gt;</c>. That endpoint resolves the file to a short-lived presigned URL.
/// The random part is 128 bits, so a URL cannot be guessed from a user id.
/// </summary>
public static partial class AccountAvatar
{
    public const string StoragePrefix = "profile/avatar/";
    public const string PublicPathPrefix = "/api/account/avatars/";

    /// <summary>Upload limit for one profile picture.</summary>
    public const long MaxBytes = 2 * 1024 * 1024;

    public static string NewFileName(AvatarImageFormat format) =>
        $"{Guid.NewGuid():N}.{format.Extension}";

    public static string StorageKey(string fileName) => StoragePrefix + fileName;

    public static string PublicUrl(string fileName) => PublicPathPrefix + fileName;

    /// <summary>True when the stored avatar URL points to a picture uploaded to HELIX (not a Google picture).</summary>
    public static bool IsUploaded(string? avatarUrl) =>
        avatarUrl is not null && avatarUrl.StartsWith(PublicPathPrefix, StringComparison.Ordinal);

    /// <summary>Object key of an uploaded avatar URL, or null for a Google/empty avatar.</summary>
    public static string? StorageKeyFromUrl(string? avatarUrl)
    {
        if (!IsUploaded(avatarUrl)) return null;
        var fileName = avatarUrl![PublicPathPrefix.Length..];
        return IsValidFileName(fileName) ? StorageKey(fileName) : null;
    }

    public static bool IsValidFileName(string? fileName) =>
        fileName is not null && FileNamePattern().IsMatch(fileName);

    [GeneratedRegex("^[0-9a-f]{32}\\.(jpg|png|webp)$", RegexOptions.CultureInvariant)]
    private static partial Regex FileNamePattern();
}
