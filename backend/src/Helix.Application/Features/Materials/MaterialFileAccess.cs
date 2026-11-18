using Helix.Application.Contracts.Services;
using Helix.Domain.Enums;

namespace Helix.Application.Features.Materials;

/// <summary>
/// Turns a material the caller is already authorized for into a short-lived URL: links are
/// returned as-is, files get a 15-minute presigned URL (inline preview or attachment download).
/// </summary>
public static class MaterialFileAccess
{
    private static readonly TimeSpan Expiry = TimeSpan.FromMinutes(15);

    public static async Task<string> GetUrlAsync(
        IFileStorageService storage, FileType fileType, string title, string fileUrl, bool download,
        CancellationToken cancellationToken)
    {
        if (fileType == FileType.Link) return fileUrl;
        if (!download)
            return await storage.GetPresignedUrlAsync(fileUrl, Expiry, cancellationToken);

        var extension = fileType switch
        {
            FileType.Pdf => ".pdf",
            FileType.Docx => ".docx",
            FileType.Video => ".mp4",
            FileType.Audio => Path.GetExtension(fileUrl),
            _ => "",
        };
        var filename = title.EndsWith(extension, StringComparison.OrdinalIgnoreCase) ? title : title + extension;
        return await storage.GetPresignedDownloadUrlAsync(fileUrl, filename, Expiry, cancellationToken);
    }
}
