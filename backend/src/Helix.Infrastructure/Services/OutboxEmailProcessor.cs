using System.Threading.Channels;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace Helix.Infrastructure.Services;

/// <summary>
/// Transactional Outbox processor. Periodically reads pending email jobs from database
/// and delivers them via IEmailService with retries. Survives server crashes and restarts.
/// </summary>
public sealed class OutboxEmailProcessor : BackgroundService, IOutboxEmailProcessor
{
    private readonly IServiceScopeFactory _scopeFactory;
    private readonly ILogger<OutboxEmailProcessor> _logger;
    private readonly Channel<bool> _signal = Channel.CreateBounded<bool>(new BoundedChannelOptions(1)
    {
        FullMode = BoundedChannelFullMode.DropOldest,
        SingleReader = true,
        SingleWriter = false
    });

    public OutboxEmailProcessor(IServiceScopeFactory scopeFactory, ILogger<OutboxEmailProcessor> logger)
    {
        _scopeFactory = scopeFactory;
        _logger = logger;
    }

    public void Trigger()
    {
        _signal.Writer.TryWrite(true);
    }

    public async Task<int> ProcessPendingJobsAsync(CancellationToken cancellationToken = default)
    {
        await using var scope = _scopeFactory.CreateAsyncScope();
        var context = scope.ServiceProvider.GetRequiredService<IApplicationDbContext>();
        var emailService = scope.ServiceProvider.GetRequiredService<IEmailService>();

        var pendingJobs = await context.OutboxEmailJobs
            .Where(job => job.Status == OutboxEmailStatus.Pending && job.RetryCount < 3)
            .OrderBy(job => job.CreatedAt)
            .Take(20)
            .ToListAsync(cancellationToken);

        if (pendingJobs.Count == 0)
            return 0;

        foreach (var job in pendingJobs)
        {
            try
            {
                await emailService.SendEmailAsync(job.ToEmail, job.Subject, job.Body, cancellationToken);
                job.Status = OutboxEmailStatus.Sent;
                job.SentAt = DateTimeOffset.UtcNow;
                job.LastError = null;
            }
            catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
            {
                throw;
            }
            catch (Exception ex)
            {
                job.RetryCount++;
                job.LastError = ex.Message.Length > 1000 ? ex.Message[..1000] : ex.Message;
                if (job.RetryCount >= 3)
                {
                    job.Status = OutboxEmailStatus.Failed;
                }
                _logger.LogWarning(ex, "Failed to send outbox email job #{JobId} to {ToEmail}. Attempt {RetryCount}/3.",
                    job.Id, job.ToEmail, job.RetryCount);
            }
            job.UpdatedAt = DateTimeOffset.UtcNow;
            await context.SaveChangesAsync(cancellationToken);

            // Polite delay between outbound SMTP emails to avoid connection floods and SMTP throttling
            if (!cancellationToken.IsCancellationRequested)
            {
                await Task.Delay(100, cancellationToken);
            }
        }

        return pendingJobs.Count;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        _logger.LogInformation("Outbox email processor started.");

        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                int processed;
                do
                {
                    processed = await ProcessPendingJobsAsync(stoppingToken);
                } while (processed > 0 && !stoppingToken.IsCancellationRequested);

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
