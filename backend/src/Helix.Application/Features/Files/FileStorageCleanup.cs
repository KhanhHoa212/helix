using Helix.Application.Contracts.Services;
using Helix.Application.Contracts.Persistence;
using Helix.Domain.Entities;

namespace Helix.Application.Features.Files;

internal static class FileStorageCleanup
{
    public static void EnqueueAssignmentFiles(IApplicationDbContext context, IEnumerable<string> storageKeys)
    {
        foreach (var key in storageKeys.Where(key => !string.IsNullOrWhiteSpace(key)).Distinct(StringComparer.Ordinal))
        {
            context.AssignmentFileDeletions.Add(new AssignmentFileDeletion
            {
                StorageKey = key,
                RetryAt = DateTimeOffset.UtcNow
            });
        }
    }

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
