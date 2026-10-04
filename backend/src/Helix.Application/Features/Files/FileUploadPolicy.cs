namespace Helix.Application.Features.Files;

/// <summary>
/// Single source of truth for user-facing upload rules (BR-39/40/41).
/// Mirrors <c>R2Options.MaxFileSizeBytes</c> default (10 MB); the infrastructure
/// service re-checks size as defense-in-depth.
/// </summary>
public static class FileUploadPolicy
{
    public const long MaxFileSizeBytes = 10 * 1024 * 1024;

    public static readonly IReadOnlySet<string> AllowedExtensions =
        new HashSet<string>(StringComparer.OrdinalIgnoreCase)
        {
            ".pdf", ".doc", ".docx", ".ppt", ".pptx",
            ".xls", ".xlsx", ".csv", ".txt",
            ".mp4", ".png", ".jpg", ".jpeg",
            ".mp3", ".wav", ".m4a", ".ogg"
        };
}
