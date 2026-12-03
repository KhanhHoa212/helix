using System.Threading.Channels;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace Helix.Infrastructure.Services;

/// <summary>
/// Transactional Outbox processor. Periodically claims due email jobs with a database
/// lease and delivers them via IEmailService with retries. The claim statement
/// (FOR UPDATE SKIP LOCKED) makes any number of instances safe: every job is owned by
/// exactly one processor at a time, and jobs abandoned by a crashed instance return
/// to the queue once their lease expires.
/// </summary>
public sealed class OutboxEmailProcessor : BackgroundService, IOutboxEmailProcessor
{
    private const int BatchSize = 20;

    /// <summary>
    /// Bodies carry live activation and password-reset links. Once a job is finished (sent or
    /// given up) the body is replaced, so the outbox table never keeps usable tokens around.
    /// </summary>
    internal const string RemovedBody = "[removed after processing]";

    // A send can legitimately take as long as SmtpOptions.TimeoutSeconds (up to 5 minutes),
    // so the claim is heartbeated while the SMTP call is in flight, not only between jobs.
    // On a hard crash the unfinished batch is re-queued within this window.
    private static readonly TimeSpan Lease = TimeSpan.FromMinutes(2);

    private readonly IServiceScopeFactory _scopeFactory;
    private readonly ILogger<OutboxEmailProcessor> _logger;
    private readonly TimeSpan _heartbeatInterval;
    // Liveness for the admin monitoring page; unrelated to the claim heartbeat above.
    private readonly WorkerHeartbeat? _workerHeartbeat;
    private readonly string _claimantId = $"{Environment.MachineName}:{Environment.ProcessId}";
    private readonly Channel<bool> _signal = Channel.CreateBounded<bool>(new BoundedChannelOptions(1)
    {
        FullMode = BoundedChannelFullMode.DropOldest,
        SingleReader = true,
        SingleWriter = false
    });

    public OutboxEmailProcessor(
        IServiceScopeFactory scopeFactory,
        ILogger<OutboxEmailProcessor> logger,
        WorkerHeartbeat? heartbeat = null)
        : this(scopeFactory, logger, TimeSpan.FromSeconds(30), heartbeat)
    {
    }

    internal OutboxEmailProcessor(
        IServiceScopeFactory scopeFactory,
        ILogger<OutboxEmailProcessor> logger,
        TimeSpan heartbeatInterval,
        WorkerHeartbeat? workerHeartbeat = null)
    {
        _scopeFactory = scopeFactory;
        _logger = logger;
        _heartbeatInterval = heartbeatInterval;
        _workerHeartbeat = workerHeartbeat;
    }

    public void Trigger()
    {
        _signal.Writer.TryWrite(true);
    }

    /// <summary>An email still undelivered after this long is reported as stuck.</summary>
    internal static readonly TimeSpan StuckAfter = TimeSpan.FromMinutes(15);

    private static readonly TimeSpan HealthCheckInterval = TimeSpan.FromMinutes(5);
    private DateTimeOffset _lastHealthCheck = DateTimeOffset.UtcNow;

    /// <summary>
    /// Makes delivery problems visible in the logs: the API answers activation/reset requests
    /// with a generic success, so without this an SMTP outage would fail silently. Reports
    /// emails undelivered for longer than <see cref="StuckAfter"/> (warning) and emails that
    /// failed permanently since the previous check (error). Returns (stuck, newlyFailed).
    /// </summary>
    internal async Task<(int Stuck, int NewlyFailed)> ReportDeliveryHealthAsync(
        DateTimeOffset now, CancellationToken cancellationToken = default)
    {
        await using var scope = _scopeFactory.CreateAsyncScope();
        var context = scope.ServiceProvider.GetRequiredService<IApplicationDbContext>();
        var stuckBefore = now - StuckAfter;
        var failedSince = _lastHealthCheck;

        var stuck = await context.OutboxEmailJobs.AsNoTracking()
            .CountAsync(job => (job.Status == OutboxEmailStatus.Pending || job.Status == OutboxEmailStatus.Processing)
                && job.CreatedAt < stuckBefore, cancellationToken);
        var newlyFailed = await context.OutboxEmailJobs.AsNoTracking()
            .CountAsync(job => job.Status == OutboxEmailStatus.Failed && job.UpdatedAt >= failedSince, cancellationToken);
        _lastHealthCheck = now;

        if (stuck > 0)
            _logger.LogWarning(
                "Outbox email backlog: {Count} email(s) still undelivered after {Minutes} minutes. Check SMTP settings and the worker.",
                stuck, (int)StuckAfter.TotalMinutes);
        if (newlyFailed > 0)
            _logger.LogError(
                "Outbox email failures: {Count} email(s) were given up since {Since:u} (SMTP errors or links that expired before delivery).",
                newlyFailed, failedSince);
        return (stuck, newlyFailed);
    }

    public async Task<int> ProcessPendingJobsAsync(CancellationToken cancellationToken = default)
    {
        await using var scope = _scopeFactory.CreateAsyncScope();
        var context = scope.ServiceProvider.GetRequiredService<IApplicationDbContext>();
        var emailService = scope.ServiceProvider.GetRequiredService<IEmailService>();

        // The claim owns the jobs for this cycle; a competing instance receives different
        // rows or an empty batch, never the same mail.
        var claimedJobs = await context.ClaimPendingOutboxJobsAsync(
            _claimantId, BatchSize, Lease, DateTimeOffset.UtcNow, cancellationToken);

        if (claimedJobs.Count == 0)
            return 0;

        try
        {
            foreach (var job in claimedJobs)
            {
                if (job.ExpiresAt is { } expiresAt && expiresAt <= DateTimeOffset.UtcNow)
                {
                    job.Status = OutboxEmailStatus.Failed;
                    job.LastError = "Expired before delivery.";
                    job.Body = RemovedBody;
                    job.UpdatedAt = DateTimeOffset.UtcNow;
                    await PersistProcessedJobsAsync(context);
                    continue;
                }

                try
                {
                    await SendWithHeartbeatAsync(context, emailService, job, cancellationToken);
                    job.Status = OutboxEmailStatus.Sent;
                    job.SentAt = DateTimeOffset.UtcNow;
                    job.LastError = null;
                    job.Body = RemovedBody;
                }
                catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
                {
                    throw;
                }
                catch (Exception ex)
                {
                    job.RetryCount++;
                    job.LastError = ex.Message.Length > 1000 ? ex.Message[..1000] : ex.Message;
                    var givenUp = OutboxEmailRetryPolicy.ShouldGiveUp(job.RetryCount, job.ExpiresAt is not null, ex);
                    if (givenUp)
                    {
                        job.Status = OutboxEmailStatus.Failed;
                        job.Body = RemovedBody; // never retried again; a new link must be requested
                    }
                    // The job id identifies the recipient; the address itself stays out of the logs.
                    _logger.LogWarning(ex,
                        "Failed to send outbox email job #{JobId} (attempt {RetryCount}). {Outcome}",
                        job.Id, job.RetryCount,
                        givenUp
                            ? "Given up."
                            : $"Retrying in {OutboxEmailRetryPolicy.BackoffAfter(job.RetryCount)} minute(s).");
                }
                job.UpdatedAt = DateTimeOffset.UtcNow;

                // Persist after every job: a crash can only ever repeat the single email
                // that was in flight, never an already-confirmed outcome.
                await PersistProcessedJobsAsync(context);

                // Keep the lease fresh while the batch is processed so a slow SMTP server
                // cannot let another instance reclaim jobs that are still being worked on.
                await HeartbeatQuietlyAsync(context);

                // Polite delay between outbound SMTP emails to avoid connection floods and SMTP throttling
                if (!cancellationToken.IsCancellationRequested)
                {
                    await Task.Delay(50, cancellationToken);
                }
            }
        }
        finally
        {
            // A shutdown mid-batch must not lose the outcomes confirmed so far...
            await PersistProcessedJobsAsync(context);
            // ...nor keep the unreached jobs locked for the whole lease: returning them
            // to pending lets another instance (or the next start) begin immediately.
            await ReleaseClaimsQuietlyAsync(context);
        }

        return claimedJobs.Count;
    }

    private async Task SendWithHeartbeatAsync(
        IApplicationDbContext context,
        IEmailService emailService,
        OutboxEmailJob job,
        CancellationToken cancellationToken)
    {
        using var heartbeatCts = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        var heartbeat = KeepLeaseAliveAsync(context, heartbeatCts.Token);
        try
        {
            await emailService.SendEmailAsync(job.ToEmail, job.Subject, job.Body, cancellationToken);
        }
        finally
        {
            heartbeatCts.Cancel();
            try
            {
                await heartbeat;
            }
            catch (OperationCanceledException) when (heartbeatCts.IsCancellationRequested)
            {
                // Expected: the send finished or was cancelled.
            }
        }
    }

    private async Task KeepLeaseAliveAsync(IApplicationDbContext context, CancellationToken cancellationToken)
    {
        while (true)
        {
            await Task.Delay(_heartbeatInterval, cancellationToken);
            await HeartbeatQuietlyAsync(context, cancellationToken);
        }
    }

    private async Task PersistProcessedJobsAsync(IApplicationDbContext context)
    {
        try
        {
            await context.SaveChangesAsync(CancellationToken.None);
        }
        catch (DbUpdateConcurrencyException)
        {
            // Another processor instance persisted an overlapping job first. Remaining
            // jobs stay pending and are picked up on the next cycle.
            _logger.LogInformation("Outbox job state was concurrently updated by another processor instance.");
        }
    }

    private async Task HeartbeatQuietlyAsync(
        IApplicationDbContext context,
        CancellationToken cancellationToken = default)
    {
        try
        {
            await context.HeartbeatOutboxClaimsAsync(_claimantId, DateTimeOffset.UtcNow, cancellationToken);
        }
        catch (Exception ex)
        {
            // A missed heartbeat only means the lease may expire; the lease expiry
            // path re-queues the job, so failing the batch is never worth it.
            _logger.LogDebug(ex, "Outbox claim heartbeat failed; relying on lease expiry.");
        }
    }

    private async Task ReleaseClaimsQuietlyAsync(IApplicationDbContext context)
    {
        try
        {
            await context.ReleaseOutboxClaimsAsync(_claimantId, CancellationToken.None);
        }
        catch (Exception ex)
        {
            // Best-effort: an unreleased claim still expires with its lease.
            _logger.LogWarning(ex, "Failed to release outbox claims on shutdown; lease expiry will recover them.");
        }
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        _logger.LogInformation("Outbox email processor started as claimant {ClaimantId}.", _claimantId);

        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                int processed;
                do
                {
                    processed = await ProcessPendingJobsAsync(stoppingToken);
                } while (processed > 0 && !stoppingToken.IsCancellationRequested);

                if (DateTimeOffset.UtcNow - _lastHealthCheck >= HealthCheckInterval)
                    await ReportDeliveryHealthAsync(DateTimeOffset.UtcNow, stoppingToken);
                _workerHeartbeat?.Completed(WorkerHeartbeat.Email);

                // Wait for either a trigger signal or a 10-second polling timeout
                using var timeoutCts = new CancellationTokenSource(TimeSpan.FromSeconds(10));
                using var linkedCts = CancellationTokenSource.CreateLinkedTokenSource(stoppingToken, timeoutCts.Token);
                try
                {
                    await _signal.Reader.WaitToReadAsync(linkedCts.Token);
                    while (_signal.Reader.TryRead(out _)) { }
                }
                catch (OperationCanceledException) when (!stoppingToken.IsCancellationRequested)
                {
                    // 10-second polling timeout elapsed — proceed to next check
                }
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                break;
            }
            catch (Exception ex)
            {
                _workerHeartbeat?.Failed(WorkerHeartbeat.Email, ex);
                _logger.LogError(ex, "Error processing outbox email jobs.");
                try
                {
                    await Task.Delay(TimeSpan.FromSeconds(5), stoppingToken);
                }
                catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
                {
                    break;
                }
            }
        }

        _logger.LogInformation("Outbox email processor stopped.");
    }
}
