using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Audit.Archive;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.Infrastructure.Options;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using Npgsql;

namespace Helix.Infrastructure.Services;

/// <summary>
/// Moves whole Vietnam-time months of <c>audit_logs</c> older than the hot window into a verified zip in R2
/// and then deletes them from PostgreSQL. Per month: claim, export, upload, verify (re-download and hash, then
/// row count), mark deleting, delete in batches, complete. A row is deleted only after the uploaded file was
/// downloaded again, its SHA-256 matched and the row count still matched. The run stops at the first failure.
/// </summary>
public sealed class AuditLogArchiveWorker(
    IServiceScopeFactory scopes,
    IOptions<AuditArchiveOptions> options,
    IOptions<R2Options> r2,
    ILogger<AuditLogArchiveWorker> logger,
    WorkerHeartbeat? heartbeat = null,
    TimeSpan? firstDelay = null)
    : BackgroundService
{
    private const int DeleteBatchSize = 1000;
    private static readonly TimeSpan Interval = TimeSpan.FromHours(24);
    private static readonly TimeSpan DefaultFirstDelay = TimeSpan.FromMinutes(10);

    private const string UploadFailed = "UploadFailed";
    private const string VerifyFailed = "VerifyFailed";
    private const string DatabaseError = "DatabaseError";
    private const string TooLarge = "TooLarge";
    private const string RowCountMismatch = "RowCountMismatch";

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        try { await Task.Delay(firstDelay ?? DefaultFirstDelay, stoppingToken); }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested) { return; }

        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                await RunOnceAsync(stoppingToken);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested) { break; }
            catch (Exception exception)
            {
                heartbeat?.Failed(WorkerHeartbeat.AuditArchive, exception);
                logger.LogError("Audit log archive run failed ({ErrorType}); it will retry.", exception.GetType().Name);
            }

            try { await Task.Delay(Interval, stoppingToken); }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested) { break; }
        }
    }

    /// <summary>One run over every candidate month, oldest first. Returns the months completed.</summary>
    internal async Task<int> RunOnceAsync(CancellationToken cancellationToken)
    {
        var (months, failedManifestCode) = await FindCandidateMonthsAsync(cancellationToken);

        var completed = 0;
        Exception? failure = null;
        foreach (var (year, month) in months)
        {
            var result = await ArchiveMonthAsync(year, month, cancellationToken);
            if (result.Outcome == MonthOutcome.Completed)
            {
                completed++;
            }
            else if (result.Outcome == MonthOutcome.Failed)
            {
                failure = result.Failure;
                break; // later months wait for the next day
            }
        }

        // A terminal failed month (needs a person) is skipped, but must keep showing as a failure on the monitoring page.
        if (failure is null && failedManifestCode is not null)
            failure = new AuditArchiveFailureException(failedManifestCode, null);

        if (failure is null)
            heartbeat?.Completed(WorkerHeartbeat.AuditArchive);
        else
            heartbeat?.Failed(WorkerHeartbeat.AuditArchive, failure);
        return completed;
    }

    private async Task<(List<(int Year, int Month)> Months, string? FailedManifestCode)> FindCandidateMonthsAsync(
        CancellationToken cancellationToken)
    {
        await using var scope = scopes.CreateAsyncScope();
        var context = scope.ServiceProvider.GetRequiredService<IApplicationDbContext>();
        var clock = scope.ServiceProvider.GetRequiredService<IDateTimeService>();
        var now = ToUtcOffset(clock.UtcNow);

        var manifests = await context.AuditLogArchives.AsNoTracking()
            .Select(a => new { a.PeriodStart, a.Status, a.FailureCode })
            .ToListAsync(cancellationToken);

        var skip = new HashSet<(int, int)>();
        var completedMonths = new HashSet<(int, int)>();
        string? failedCode = null;
        var months = new SortedSet<(int Year, int Month)>();
        foreach (var manifest in manifests)
        {
            var key = AuditArchiveWindow.MonthOf(manifest.PeriodStart);
            if (manifest.Status is AuditLogArchiveStatus.Exporting or AuditLogArchiveStatus.Deleting)
            {
                months.Add(key);
                continue;
            }

            skip.Add(key); // completed, or failed and waiting for a person
            if (manifest.Status == AuditLogArchiveStatus.Completed)
                completedMonths.Add(key);
            else if (manifest.Status == AuditLogArchiveStatus.Failed)
                failedCode ??= manifest.FailureCode ?? "Failed";
        }

        var oldest = await context.AuditLogs.AsNoTracking()
            .Select(l => (DateTimeOffset?)l.CreatedAt)
            .MinAsync(cancellationToken);
        if (oldest is { } first)
        {
            var (year, month) = AuditArchiveWindow.MonthOf(first);
            if (completedMonths.Contains((year, month)))
                logger.LogWarning("Audit log month {Period} is archived but still has rows; they were left in place.",
                    AuditArchiveWindow.Period(year, month));
            while (AuditArchiveWindow.IsEligible(AuditArchiveWindow.Bounds(year, month).End, now, options.Value.HotDays))
            {
                months.Add((year, month));
                (year, month) = month == 12 ? (year + 1, 1) : (year, month + 1);
            }
        }

        return (months.Where(m => !skip.Contains(m)).ToList(), failedCode);
    }

    private async Task<MonthResult> ArchiveMonthAsync(int year, int month, CancellationToken cancellationToken)
    {
        var period = AuditArchiveWindow.Period(year, month);
        await using var scope = scopes.CreateAsyncScope();
        var context = scope.ServiceProvider.GetRequiredService<IApplicationDbContext>();
        var storage = scope.ServiceProvider.GetRequiredService<IFileStorageService>();
        var clock = scope.ServiceProvider.GetRequiredService<IDateTimeService>();

        try
        {
            var manifest = await ClaimAsync(context, clock, year, month, period, cancellationToken);
            if (manifest is null)
                return MonthResult.Skipped;

            if (manifest.Status == AuditLogArchiveStatus.Exporting)
            {
                await ExportUploadAndVerifyAsync(context, storage, manifest, year, month, cancellationToken);
                manifest.Status = AuditLogArchiveStatus.Deleting;
                await StepAsync(DatabaseError, cancellationToken, () => context.SaveChangesAsync(cancellationToken));
            }

            await DeleteAsync(context, manifest, cancellationToken);

            var now = ToUtcOffset(clock.UtcNow);
            manifest.Status = AuditLogArchiveStatus.Completed;
            manifest.CompletedAt = now;
            manifest.FailureCode = null;
            context.AuditLogs.Add(new AuditLog
            {
                ActorUserId = null,
                Action = "Audit.Archived",
                EntityType = "AuditArchive",
                EntityId = period,
                Details = $"Rows={manifest.RowCount}; Bytes={manifest.ByteSize}; Sha256={manifest.Sha256}",
                IpAddress = null,
                UserAgent = null,
            });
            await StepAsync(DatabaseError, cancellationToken, () => context.SaveChangesAsync(cancellationToken));

            logger.LogInformation("Archived audit log month {Period}: {Rows} rows, {Bytes} bytes.",
                period, manifest.RowCount, manifest.ByteSize);
            return MonthResult.Done;
        }
        catch (AuditArchiveFailureException failure)
        {
            await RecordFailureAsync(context, period, failure, cancellationToken);
            return MonthResult.Fail(failure.InnerException ?? failure);
        }
        catch (Exception exception) when (!(exception is OperationCanceledException && cancellationToken.IsCancellationRequested))
        {
            var failure = new AuditArchiveFailureException(DatabaseError, exception);
            await RecordFailureAsync(context, period, failure, cancellationToken);
            return MonthResult.Fail(exception);
        }
    }

    /// <summary>Returns the manifest to work on, or null when the month is skipped (nothing to do or held elsewhere).</summary>
    private async Task<AuditLogArchive?> ClaimAsync(IApplicationDbContext context, IDateTimeService clock,
        int year, int month, string period, CancellationToken cancellationToken)
    {
        var (start, end) = AuditArchiveWindow.Bounds(year, month);
        var existing = await StepAsync(DatabaseError, cancellationToken, () =>
            context.AuditLogArchives.FirstOrDefaultAsync(a => a.Period == period, cancellationToken));

        if (existing is null)
        {
            var hasRows = await StepAsync(DatabaseError, cancellationToken, () =>
                context.AuditLogs.AsNoTracking()
                    .AnyAsync(l => l.CreatedAt >= start && l.CreatedAt < end, cancellationToken));
            if (!hasRows)
                return null;

            var row = new AuditLogArchive
            {
                Period = period,
                PeriodStart = start,
                PeriodEnd = end,
                StorageKey = AuditArchiveWindow.StorageKey(year, month),
                Status = AuditLogArchiveStatus.Exporting,
            };
            context.AuditLogArchives.Add(row);
            try
            {
                await context.SaveChangesAsync(cancellationToken);
            }
            catch (Exception exception) when (exception.GetBaseException() is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation })
            {
                context.DiscardTrackedChanges();
                logger.LogInformation("Audit log month {Period} is held by another instance; skipped.", period);
                return null;
            }
            catch (Exception exception) when (!(exception is OperationCanceledException && cancellationToken.IsCancellationRequested))
            {
                throw new AuditArchiveFailureException(DatabaseError, exception);
            }

            return row;
        }

        if (existing.Status is not (AuditLogArchiveStatus.Exporting or AuditLogArchiveStatus.Deleting))
            return null;

        var now = ToUtcOffset(clock.UtcNow);
        existing.UpdatedAt = now;
        try
        {
            await context.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException)
        {
            context.DiscardTrackedChanges();
            logger.LogInformation("Audit log month {Period} was claimed by another instance; skipped.", period);
            return null;
        }
        catch (Exception exception) when (!(exception is OperationCanceledException && cancellationToken.IsCancellationRequested))
        {
            throw new AuditArchiveFailureException(DatabaseError, exception);
        }

        return existing;
    }

    private async Task ExportUploadAndVerifyAsync(IApplicationDbContext context, IFileStorageService storage,
        AuditLogArchive manifest, int year, int month, CancellationToken cancellationToken)
    {
        await using var file = await StepAsync(DatabaseError, cancellationToken, () => Task.FromResult(new FileStream(
            Path.Combine(Path.GetTempPath(), $"helix-audit-{Guid.NewGuid():N}.zip"),
            FileMode.CreateNew, FileAccess.ReadWrite, FileShare.None, 81920,
            FileOptions.DeleteOnClose | FileOptions.Asynchronous)));

        var written = await StepAsync(DatabaseError, cancellationToken, () => AuditArchiveFileWriter.WriteAsync(
            context, manifest.PeriodStart, manifest.PeriodEnd, AuditArchiveWindow.EntryName(year, month),
            file, cancellationToken));
        if (written.RowCount == 0 || written.LastAuditLogId is null)
            throw new AuditArchiveFailureException(RowCountMismatch, null);

        await StepAsync(DatabaseError, cancellationToken, async () =>
        {
            await file.FlushAsync(cancellationToken);
            file.Position = 0;
            manifest.Sha256 = AuditArchiveFileWriter.ComputeSha256Hex(file);
            manifest.RowCount = written.RowCount;
            manifest.LastAuditLogId = written.LastAuditLogId;
            manifest.ByteSize = file.Length;
            await context.SaveChangesAsync(cancellationToken);
        });

        if (manifest.ByteSize > r2.Value.MaxFileSizeBytes)
            throw new AuditArchiveFailureException(TooLarge, null);

        await StepAsync(UploadFailed, cancellationToken, async () =>
        {
            file.Position = 0;
            await storage.UploadFileAtKeyAsync(file, AuditArchiveWindow.FileName(year, month),
                "application/zip", manifest.StorageKey, cancellationToken);
        });

        await StepAsync(VerifyFailed, cancellationToken, async () =>
        {
            await using var downloaded = await storage.DownloadFileAsync(manifest.StorageKey, cancellationToken)
                ?? throw new AuditArchiveFailureException(VerifyFailed, null);
            var actual = AuditArchiveFileWriter.ComputeSha256Hex(downloaded);
            if (!string.Equals(actual, manifest.Sha256, StringComparison.OrdinalIgnoreCase))
                throw new AuditArchiveFailureException(VerifyFailed, null);
        });

        var start = manifest.PeriodStart;
        var end = manifest.PeriodEnd;
        var lastId = manifest.LastAuditLogId!.Value;
        var remaining = await StepAsync(DatabaseError, cancellationToken, () =>
            context.AuditLogs.AsNoTracking()
                .CountAsync(l => l.CreatedAt >= start && l.CreatedAt < end && l.Id <= lastId, cancellationToken));
        if (remaining != manifest.RowCount)
            throw new AuditArchiveFailureException(RowCountMismatch, null);
    }

    private static async Task DeleteAsync(IApplicationDbContext context, AuditLogArchive manifest,
        CancellationToken cancellationToken)
    {
        // A resumed 'deleting' row always has the id recorded before the upload; without it nothing may be deleted.
        if (manifest.LastAuditLogId is not { } lastId)
            throw new AuditArchiveFailureException(RowCountMismatch, null);

        int deleted;
        do
        {
            deleted = await StepAsync(DatabaseError, cancellationToken, () => context.PurgeArchivedAuditLogsAsync(
                manifest.PeriodStart, manifest.PeriodEnd, lastId, DeleteBatchSize, cancellationToken));
        } while (deleted >= DeleteBatchSize);
    }

    /// <summary>Records the failure on the manifest; a failure to record is logged and the run stops anyway.</summary>
    private async Task RecordFailureAsync(IApplicationDbContext context, string period,
        AuditArchiveFailureException failure, CancellationToken cancellationToken)
    {
        var errorType = (failure.InnerException ?? failure).GetType().Name;
        try
        {
            context.DiscardTrackedChanges();
            var row = await context.AuditLogArchives.FirstOrDefaultAsync(a => a.Period == period, cancellationToken);
            if (row is not null)
            {
                row.Attempts += 1;
                row.FailureCode = failure.Code;
                if (failure.Code is TooLarge or RowCountMismatch)
                    row.Status = AuditLogArchiveStatus.Failed;
                await context.SaveChangesAsync(cancellationToken);
            }

            logger.LogWarning("Audit log month {Period} failed with {FailureCode} ({ErrorType}).",
                period, failure.Code, errorType);
        }
        catch (Exception exception) when (!(exception is OperationCanceledException && cancellationToken.IsCancellationRequested))
        {
            logger.LogError("Audit log month {Period} failed with {FailureCode} ({ErrorType}) and the failure could not be recorded ({RecordErrorType}).",
                period, failure.Code, errorType, exception.GetType().Name);
        }
    }

    private static async Task<T> StepAsync<T>(string code, CancellationToken cancellationToken, Func<Task<T>> action)
    {
        try
        {
            return await action();
        }
        catch (Exception exception) when (exception is not AuditArchiveFailureException
            && !(exception is OperationCanceledException && cancellationToken.IsCancellationRequested))
        {
            throw new AuditArchiveFailureException(code, exception);
        }
    }

    private static Task StepAsync(string code, CancellationToken cancellationToken, Func<Task> action) =>
        StepAsync(code, cancellationToken, async () => { await action(); return true; });

    private static DateTimeOffset ToUtcOffset(DateTime utc) => new(DateTime.SpecifyKind(utc, DateTimeKind.Utc));

    private enum MonthOutcome { Skipped, Completed, Failed }

    private sealed record MonthResult(MonthOutcome Outcome, Exception? Failure)
    {
        public static readonly MonthResult Skipped = new(MonthOutcome.Skipped, null);
        public static readonly MonthResult Done = new(MonthOutcome.Completed, null);
        public static MonthResult Fail(Exception failure) => new(MonthOutcome.Failed, failure);
    }
}

/// <summary>A failed archive step. The message is the failure code only; the inner exception is never logged beyond its type.</summary>
internal sealed class AuditArchiveFailureException(string code, Exception? inner) : Exception(code, inner)
{
    public string Code { get; } = code;
}
