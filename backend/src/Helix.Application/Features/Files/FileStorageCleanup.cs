using Helix.Application.Contracts.Services;

namespace Helix.Application.Features.Files;

internal static class FileStorageCleanup
{
    public static async Task DeleteBestEffortAsync(
        IFileStorageService storage,
        IEnumerable<string> storageKeys)
    {
        foreach (var storageKey in storageKeys)
        {
            try
            {
                await storage.DeleteFileAsync(storageKey, CancellationToken.None);
            }
            catch
            {
                // Preserve the original upload/database exception. Storage cleanup
                // can be retried later from provider logs without masking its cause.
            }
        }
    }
}
