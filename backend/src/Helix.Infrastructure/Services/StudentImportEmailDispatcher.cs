using System.Threading.Channels;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Notifications;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace Helix.Infrastructure.Services;

/// <summary>
/// Bounded, host-managed best-effort delivery. The queue is not durable across restarts;
/// existing Admin resend remains the recovery path. No request-scoped service is captured.
/// </summary>
public sealed class StudentImportEmailDispatcher : BackgroundService, IStudentImportEmailDispatcher
{
    private readonly Channel<IReadOnlyList<StudentImportActivationEmail>> _queue =
        Channel.CreateBounded<IReadOnlyList<StudentImportActivationEmail>>(new BoundedChannelOptions(20)
        {
            SingleReader = true, FullMode = BoundedChannelFullMode.Wait
        });
    private readonly IServiceScopeFactory _scopeFactory;
    private readonly ILogger<StudentImportEmailDispatcher> _logger;

    public StudentImportEmailDispatcher(IServiceScopeFactory scopeFactory, ILogger<StudentImportEmailDispatcher> logger)
    {
        _scopeFactory = scopeFactory;
        _logger = logger;
    }

    public void Queue(IReadOnlyList<StudentImportActivationEmail> emails)
    {
        if (!_queue.Writer.TryWrite(emails.ToArray()))
            _logger.LogWarning("Activation email queue is full or stopped; {Count} accounts need Admin resend.", emails.Count);
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        try
        {
            await foreach (var emails in _queue.Reader.ReadAllAsync(stoppingToken))
            {
                await Parallel.ForEachAsync(emails,
                    new ParallelOptions { MaxDegreeOfParallelism = 5, CancellationToken = stoppingToken },
                    async (job, cancellationToken) =>
                    {
                        try
                        {
                            await using var scope = _scopeFactory.CreateAsyncScope();
                            var context = scope.ServiceProvider.GetRequiredService<IApplicationDbContext>();
                            // Do not send a superseded token after Admin resend or successful activation.
                            var stillPending = await context.Users.AsNoTracking().AnyAsync(user =>
                                user.Id == job.UserId && user.Status == UserStatus.Pending
                                && user.ActivationToken == job.ActivationToken
                                && user.ActivationTokenExpiresAt > DateTimeOffset.UtcNow, cancellationToken);
                            if (!stillPending)
                                return;
                            var urls = scope.ServiceProvider.GetRequiredService<IAppUrlService>();
                            var sender = scope.ServiceProvider.GetRequiredService<IEmailService>();
                            var (subject, body) = EmailTemplates.AccountActivation(
                                job.FullName, job.Email, urls.GetActivationUrl(job.ActivationToken));
                            await sender.SendEmailAsync(job.Email, subject, body, cancellationToken);
                        }
                        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested) { }
                        catch (Exception exception)
                        {
                            _logger.LogWarning(exception, "Activation email failed for imported user {UserId}; Admin resend is available.", job.UserId);
                        }
                    });
            }
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested) { }
    }

    public override Task StopAsync(CancellationToken cancellationToken)
    {
        _queue.Writer.TryComplete();
        return base.StopAsync(cancellationToken);
    }
}
