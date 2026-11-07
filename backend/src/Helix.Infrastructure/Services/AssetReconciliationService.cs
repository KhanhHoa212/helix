using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Materials;
using Helix.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace Helix.Infrastructure.Services;

public class AssetReconciliationService : IAssetReconciliationService
{
    private readonly IApplicationDbContext _context;
    private readonly IFileStorageService _storage;
    private readonly ILogger<AssetReconciliationService> _logger;

    public AssetReconciliationService(
        IApplicationDbContext context,
        IFileStorageService storage,
        ILogger<AssetReconciliationService> logger)
    {
        _context = context;
        _storage = storage;
        _logger = logger;
    }

    public async Task<long> RecordOperationAsync(
        string operationType,
        string targetKey,
        string? sourceKey,
        long? entityId,
        string entityType,
        CancellationToken cancellationToken = default)
    {
        var log = new AssetOperationLog
        {
            OperationType = operationType,
            TargetKey = targetKey,
            SourceKey = sourceKey,
            EntityId = entityId,
            EntityType = entityType,
            Status = "pending",
            CreatedAt = DateTimeOffset.UtcNow,
            UpdatedAt = DateTimeOffset.UtcNow
        };

        _context.AssetOperationLogs.Add(log);
        await _context.SaveChangesAsync(cancellationToken);
        return log.Id;
    }

    public async Task MarkCompletedAsync(long logId, CancellationToken cancellationToken = default)
    {
        var log = await _context.AssetOperationLogs.SingleOrDefaultAsync(l => l.Id == logId, cancellationToken);
        if (log is null) return;

        log.Status = "completed";
        log.UpdatedAt = DateTimeOffset.UtcNow;
        await _context.SaveChangesAsync(cancellationToken);
    }

    public async Task MarkFailedAndCleanupAsync(long logId, string error, CancellationToken cancellationToken = default)
    {
        var log = await _context.AssetOperationLogs.SingleOrDefaultAsync(l => l.Id == logId, cancellationToken);
        if (log is null) return;

        log.Status = "failed";
        log.ErrorMessage = error;
        log.RetryCount++;
        log.UpdatedAt = DateTimeOffset.UtcNow;

        try
        {
            if (!string.IsNullOrWhiteSpace(log.TargetKey))
            {
                var isUsed = await IsKeyInActiveUseAsync(log.TargetKey, cancellationToken);
                if (!isUsed)
                {
                    if (await _storage.DeleteFileAsync(log.TargetKey, cancellationToken))
                        log.Status = "cleaned";
                    else
                        log.ErrorMessage = "Storage cleanup was not confirmed; retry required.";
                }
                else
                {
                    log.Status = "resolved_active";
                }
            }
        }
        catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
        {
            throw;
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Failed to cleanup target key {TargetKey} during immediate failure handling", log.TargetKey);
        }

        await _context.SaveChangesAsync(cancellationToken);
    }

    public async Task ReconcilePendingOrFailedLogsAsync(CancellationToken cancellationToken = default)
    {
        var threshold = DateTimeOffset.UtcNow.AddMinutes(-15);
        var abandonedLogs = await _context.AssetOperationLogs
            .Where(l => (l.Status == "pending" || l.Status == "failed") && l.CreatedAt <= threshold)
            .OrderBy(l => l.Id)
            .Take(50)
            .ToListAsync(cancellationToken);

        foreach (var log in abandonedLogs)
        {
            try
            {
                if (log.OperationType == MaterialLibraryUpload.OperationType)
                {
                    await ReconcileMaterialUploadAsync(log, cancellationToken);
                    continue;
                }
                if (!string.IsNullOrWhiteSpace(log.TargetKey))
                {
                    // CRITICAL: Check if the key is actually in use by any active entity before deleting!
                    var inUse = await IsKeyInActiveUseAsync(log.TargetKey, cancellationToken);
                    if (inUse)
                    {
                        log.Status = "resolved_active";
                        log.UpdatedAt = DateTimeOffset.UtcNow;
                        _logger.LogInformation("Asset log {LogId} for key {TargetKey} is referenced in active entities. Preserving file.", log.Id, log.TargetKey);
                        continue;
                    }

                    // Copy/import operations have no fencing token. Age alone does
                    // not prove their writer has stopped; deleting a pending target
                    // could break a slow request that commits after this scan.
                    if (log.Status == "pending")
                    {
                        log.Status = "needs_review";
                        log.UpdatedAt = DateTimeOffset.UtcNow;
                        _logger.LogWarning("Asset log {LogId} requires review: its pending writer has no cleanup fence.", log.Id);
                        continue;
                    }

                    if (!await _storage.DeleteFileAsync(log.TargetKey, cancellationToken))
                        throw new IOException("Storage cleanup was not confirmed; retry required.");
                }
                log.Status = "cleaned";
                log.UpdatedAt = DateTimeOffset.UtcNow;
            }
            catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
            {
                throw;
            }
            catch (Exception ex)
            {
                log.Status = "failed";
                log.RetryCount++;
                log.ErrorMessage = ex.Message;
                log.UpdatedAt = DateTimeOffset.UtcNow;
                _logger.LogError(ex, "Error reconciling abandoned asset log {LogId} for key {TargetKey}", log.Id, log.TargetKey);
            }
        }

        if (abandonedLogs.Count > 0)
        {
            await _context.SaveChangesAsync(cancellationToken);
        }
    }

    private async Task ReconcileMaterialUploadAsync(AssetOperationLog log, CancellationToken cancellationToken)
    {
        if (!log.EntityId.HasValue || log.EntityId.Value < 0 || string.IsNullOrWhiteSpace(log.TargetKey))
            throw new InvalidOperationException("The material upload journal is missing its owner or storage key.");

        await _context.ExecuteMaterialLibraryAsync(log.EntityId.Value, async token =>
        {
            // Re-read scalar state after acquiring the lock: another worker or
            // the upload may have completed since the batch was selected.
            var status = await _context.AssetOperationLogs.AsNoTracking()
                .Where(x => x.Id == log.Id).Select(x => x.Status).SingleAsync(token);
            if (status is not ("pending" or "failed"))
                return;

            if (await _context.Materials.AsNoTracking().AnyAsync(x => x.FileUrl == log.TargetKey, token))
                log.Status = "resolved_active";
            else if (await _storage.DeleteFileAsync(log.TargetKey, token))
                log.Status = "cleaned";
            else
            {
                log.Status = "failed";
                log.RetryCount++;
                log.ErrorMessage = "Storage cleanup was not confirmed; retry required.";
            }
            log.UpdatedAt = DateTimeOffset.UtcNow;
            await _context.SaveChangesAsync(token);
        }, cancellationToken);
    }

    private async Task<bool> IsKeyInActiveUseAsync(string key, CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(key)) return false;

        // Include historical references: removing a question from selection does not
        // make the recording or its source document disposable.
        if (await _context.Questions.AsNoTracking().AnyAsync(q => q.AudioStorageKey == key, cancellationToken)) return true;
        if (await _context.HasCatalogAuthoringSchemaAsync(cancellationToken))
        {
            if (await _context.SourceDocumentVersions.AsNoTracking().AnyAsync(s => s.StorageKey == key, cancellationToken)) return true;
            if (await _context.ContentStimulusVersions.AsNoTracking().AnyAsync(s => s.AudioStorageKey == key, cancellationToken)) return true;
        }

        var inAssignmentExercise = await _context.AssignmentExercises
            .AsNoTracking()
            .AnyAsync(e => e.SourceKey == key
                || (e.PagesJson != null && e.PagesJson.Contains(key))
                || (e.QuestionImagesJson != null && e.QuestionImagesJson.Contains(key)), cancellationToken);

        if (inAssignmentExercise) return true;

        var inExerciseTemplate = await _context.ExerciseTemplates
            .AsNoTracking()
            .AnyAsync(t => t.SourceKey == key
                || (t.PagesJson != null && t.PagesJson.Contains(key))
                || (t.QuestionImagesJson != null && t.QuestionImagesJson.Contains(key)), cancellationToken);

        if (inExerciseTemplate) return true;

        var inAttachment = await _context.AssignmentAttachments
            .AsNoTracking()
            .AnyAsync(a => a.FileUrl == key, cancellationToken);

        if (inAttachment) return true;

        var inMaterial = await _context.Materials
            .AsNoTracking()
            .AnyAsync(m => m.FileUrl == key, cancellationToken);

        if (inMaterial) return true;

        var inSubmission = await _context.SubmissionFiles
            .AsNoTracking()
            .AnyAsync(s => s.FileUrl == key, cancellationToken);

        return inSubmission;
    }
}
