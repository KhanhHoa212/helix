using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.Infrastructure.Services;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.StudentImports;

public class OutboxEmailProcessorTests
{
    [Fact]
    public async Task ProcessPendingJobs_WhenJobsClaimed_SendsEmailAndMarksAsSent()
    {
        var job = ClaimedJob(1);
        var (processor, emailService, context) = CreateProcessor([job]);

        var count = await processor.ProcessPendingJobsAsync();

        Assert.Equal(1, count);
        Assert.Equal(OutboxEmailStatus.Sent, job.Status);
        Assert.NotNull(job.SentAt);
        Assert.Null(job.LastError);
        emailService.Verify(service => service.SendEmailAsync(
            "1@example.com", "Welcome", "Welcome to Helix", It.IsAny<CancellationToken>()), Times.Once);
        context.Verify(c => c.HeartbeatOutboxClaimsAsync(
            It.IsAny<string>(), It.IsAny<DateTimeOffset>(), It.IsAny<CancellationToken>()), Times.Once);
        context.Verify(c => c.ReleaseOutboxClaimsAsync(
            It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task ProcessPendingJobs_WhenSent_RemovesTheBodyWithItsLink()
    {
        var job = ClaimedJob(1);
        var (processor, _, _) = CreateProcessor([job]);

        await processor.ProcessPendingJobsAsync();

        Assert.Equal(OutboxEmailStatus.Sent, job.Status);
        Assert.Equal(OutboxEmailProcessor.RemovedBody, job.Body);
    }

    [Fact]
    public async Task ProcessPendingJobs_WhenTheLinkExpiredBeforeDelivery_DropsTheJobWithoutSending()
    {
        // AUTH-05: a stuck queue must not deliver (or keep) a link that no longer works.
        var job = ClaimedJob(1);
        job.ExpiresAt = DateTimeOffset.UtcNow.AddMinutes(-1);
        var (processor, emailService, _) = CreateProcessor([job]);

        await processor.ProcessPendingJobsAsync();

        Assert.Equal(OutboxEmailStatus.Failed, job.Status);
        Assert.Equal("Expired before delivery.", job.LastError);
        Assert.Equal(OutboxEmailProcessor.RemovedBody, job.Body);
        emailService.Verify(service => service.SendEmailAsync(
            It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task ProcessPendingJobs_WhenTheLinkIsStillValid_SendsIt()
    {
        var job = ClaimedJob(1);
        job.ExpiresAt = DateTimeOffset.UtcNow.AddMinutes(10);
        var (processor, _, _) = CreateProcessor([job]);

        await processor.ProcessPendingJobsAsync();

        Assert.Equal(OutboxEmailStatus.Sent, job.Status);
    }

    [Fact]
    public async Task ReportDeliveryHealth_CountsStuckAndNewlyFailedEmails()
    {
        // AUTH-02: an SMTP outage must show up in the logs, not fail silently.
        var now = DateTimeOffset.UtcNow;
        var (processor, _, context) = CreateProcessor([]);
        var jobs = new List<OutboxEmailJob>
        {
            new() { Id = 1, Status = OutboxEmailStatus.Pending, CreatedAt = now.AddMinutes(-30), UpdatedAt = now.AddMinutes(-30) },
            new() { Id = 2, Status = OutboxEmailStatus.Processing, CreatedAt = now.AddMinutes(-20), UpdatedAt = now },
            new() { Id = 3, Status = OutboxEmailStatus.Pending, CreatedAt = now.AddMinutes(-1), UpdatedAt = now }, // fresh
            new() { Id = 4, Status = OutboxEmailStatus.Failed, CreatedAt = now.AddMinutes(-40), UpdatedAt = now.AddSeconds(1) },
            new() { Id = 5, Status = OutboxEmailStatus.Failed, CreatedAt = now.AddDays(-2), UpdatedAt = now.AddDays(-2) }, // old failure
            new() { Id = 6, Status = OutboxEmailStatus.Sent, CreatedAt = now.AddMinutes(-50), UpdatedAt = now },
        };
        context.Setup(c => c.OutboxEmailJobs).Returns(jobs.BuildMockDbSet().Object);

        var (stuck, newlyFailed) = await processor.ReportDeliveryHealthAsync(now.AddMinutes(1));

        Assert.Equal(2, stuck);
        Assert.Equal(1, newlyFailed);
    }

    [Fact]
    public async Task ProcessPendingJobs_WhenEmailSendFails_IncrementsRetryCountAndKeepsClaim()
    {
        var job = ClaimedJob(1);
        var (processor, emailService, _) = CreateProcessor([job]);
        emailService.Setup(service => service.SendEmailAsync(
            It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<CancellationToken>()))
            .ThrowsAsync(new InvalidOperationException("SMTP connection timeout"));

        var count = await processor.ProcessPendingJobsAsync();

        Assert.Equal(1, count);
        Assert.Equal(OutboxEmailStatus.Processing, job.Status);
        Assert.Equal(1, job.RetryCount);
        Assert.Equal("SMTP connection timeout", job.LastError);
        Assert.Null(job.SentAt);
    }

    [Fact]
    public async Task ProcessPendingJobs_WhenTransientFailureOnThirdAttempt_KeepsRetrying()
    {
        // MAIL-02: three failures used to lose the email after about six minutes of SMTP trouble.
        var job = ClaimedJob(1);
        job.RetryCount = 2;
        job.ExpiresAt = DateTimeOffset.UtcNow.AddHours(72); // activation link still valid
        var (processor, emailService, _) = CreateProcessor([job]);
        emailService.Setup(service => service.SendEmailAsync(
            It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<CancellationToken>()))
            .ThrowsAsync(new InvalidOperationException("SMTP connection timeout"));

        await processor.ProcessPendingJobsAsync();

        Assert.Equal(OutboxEmailStatus.Processing, job.Status); // the claim release returns it to pending
        Assert.Equal(3, job.RetryCount);
        Assert.NotEqual(OutboxEmailProcessor.RemovedBody, job.Body);
    }

    [Fact]
    public async Task ProcessPendingJobs_WhenNoLinkEmailReachesItsAttemptLimit_MarksAsFailed()
    {
        var job = ClaimedJob(1);
        job.RetryCount = OutboxEmailRetryPolicy.MaxAttemptsWithoutExpiry - 1;
        var (processor, emailService, _) = CreateProcessor([job]);
        emailService.Setup(service => service.SendEmailAsync(
            It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<CancellationToken>()))
            .ThrowsAsync(new InvalidOperationException("SMTP connection timeout"));

        await processor.ProcessPendingJobsAsync();

        Assert.Equal(OutboxEmailStatus.Failed, job.Status);
        Assert.Equal(OutboxEmailProcessor.RemovedBody, job.Body);
    }

    [Fact]
    public async Task ProcessPendingJobs_WhenRecipientIsRejectedAsUnknown_FailsAtOnce()
    {
        var job = ClaimedJob(1);
        job.ExpiresAt = DateTimeOffset.UtcNow.AddHours(72);
        var (processor, emailService, _) = CreateProcessor([job]);
        emailService.Setup(service => service.SendEmailAsync(
            It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<CancellationToken>()))
            .ThrowsAsync(new MailKit.Net.Smtp.SmtpCommandException(
                MailKit.Net.Smtp.SmtpErrorCode.RecipientNotAccepted,
                MailKit.Net.Smtp.SmtpStatusCode.MailboxUnavailable,
                "5.1.1 The email account that you tried to reach does not exist."));

        await processor.ProcessPendingJobsAsync();

        Assert.Equal(OutboxEmailStatus.Failed, job.Status);
        Assert.Equal(1, job.RetryCount);
        Assert.Equal(OutboxEmailProcessor.RemovedBody, job.Body);
    }

    [Fact]
    public async Task ProcessPendingJobs_WhenSendIsSlow_HeartbeatsWhileWaiting()
    {
        // A slow SMTP call must not let the 2-minute lease expire mid-send and hand the
        // same job to another instance. The fake send blocks until a heartbeat is observed.
        var job = ClaimedJob(1);
        var (processor, emailService, context) = CreateProcessor([job], TimeSpan.FromMilliseconds(15));
        var heartbeatSeen = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);

        context.Setup(c => c.HeartbeatOutboxClaimsAsync(
                It.IsAny<string>(), It.IsAny<DateTimeOffset>(), It.IsAny<CancellationToken>()))
            .Callback(() => heartbeatSeen.TrySetResult())
            .ReturnsAsync(1);
        emailService.Setup(service => service.SendEmailAsync(
                It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<CancellationToken>()))
            .Returns(() => heartbeatSeen.Task.WaitAsync(TimeSpan.FromSeconds(5)));

        var count = await processor.ProcessPendingJobsAsync();

        Assert.Equal(1, count);
        Assert.Equal(OutboxEmailStatus.Sent, job.Status);
        // One heartbeat during the send and one after the job was confirmed.
        context.Verify(c => c.HeartbeatOutboxClaimsAsync(
            It.IsAny<string>(), It.IsAny<DateTimeOffset>(), It.IsAny<CancellationToken>()), Times.AtLeast(2));
    }

    [Fact]
    public async Task ProcessPendingJobs_WhenNoJobsClaimed_ReturnsZeroWithoutSending()
    {
        // A competing instance won the whole batch: the loser must not send anything
        // and must not touch claims it does not own.
        var (processor, emailService, context) = CreateProcessor([]);

        var count = await processor.ProcessPendingJobsAsync();

        Assert.Equal(0, count);
        emailService.Verify(service => service.SendEmailAsync(
            It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Never);
        context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
        context.Verify(c => c.HeartbeatOutboxClaimsAsync(
            It.IsAny<string>(), It.IsAny<DateTimeOffset>(), It.IsAny<CancellationToken>()), Times.Never);
        context.Verify(c => c.ReleaseOutboxClaimsAsync(
            It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task ProcessPendingJobs_WhenShutdownCancelsMidBatch_PersistsConfirmedOutcomeAndReleasesRemainingClaims()
    {
        // Arrange — the second send is aborted by a shutdown signal after the first
        // email already went out; the first job's Sent mark must not be lost and the
        // second job must not stay claimed for the whole lease.
        var first = ClaimedJob(1);
        var second = ClaimedJob(2);
        var (processor, emailService, context) = CreateProcessor([first, second]);
        using var cts = new CancellationTokenSource();
        emailService.Setup(service => service.SendEmailAsync(
                "2@example.com", It.IsAny<string>(), It.IsAny<string>(), It.IsAny<CancellationToken>()))
            .Callback(() => cts.Cancel())
            .ThrowsAsync(new OperationCanceledException());

        // Act
        await Assert.ThrowsAsync<OperationCanceledException>(() => processor.ProcessPendingJobsAsync(cts.Token));

        // Assert — job #1 stays Sent (not re-sent on restart); the persist and release
        // must not use the cancelled token, otherwise the cleanup itself would throw.
        Assert.Equal(OutboxEmailStatus.Sent, first.Status);
        Assert.Equal(OutboxEmailStatus.Processing, second.Status);
        context.Verify(c => c.SaveChangesAsync(It.Is<CancellationToken>(token => !token.IsCancellationRequested)), Times.AtLeastOnce);
        context.Verify(c => c.SaveChangesAsync(It.Is<CancellationToken>(token => token.IsCancellationRequested)), Times.Never);
        context.Verify(c => c.ReleaseOutboxClaimsAsync(
            It.IsAny<string>(), It.Is<CancellationToken>(token => !token.IsCancellationRequested)), Times.Once);
    }

    [Fact]
    public async Task ProcessPendingJobs_WhenBatchSucceeds_HeartbeatsAndPersistsAfterEveryJob()
    {
        // Each confirmed outcome is persisted immediately so a hard crash can only
        // ever repeat the single email that was in flight.
        var jobs = new List<OutboxEmailJob> { ClaimedJob(1), ClaimedJob(2) };
        var (processor, _, context) = CreateProcessor(jobs);

        var count = await processor.ProcessPendingJobsAsync();

        Assert.Equal(2, count);
        Assert.All(jobs, job => Assert.Equal(OutboxEmailStatus.Sent, job.Status));
        context.Verify(c => c.HeartbeatOutboxClaimsAsync(
            It.IsAny<string>(), It.IsAny<DateTimeOffset>(), It.IsAny<CancellationToken>()), Times.Exactly(2));
        context.Verify(c => c.SaveChangesAsync(
            It.Is<CancellationToken>(token => !token.IsCancellationRequested)), Times.AtLeast(2));
    }

    private static OutboxEmailJob ClaimedJob(long id) => new()
    {
        Id = id,
        ToEmail = $"{id}@example.com",
        Subject = "Welcome",
        Body = "Welcome to Helix",
        Status = OutboxEmailStatus.Processing,
        RetryCount = 0
    };

    private static (OutboxEmailProcessor Processor, Mock<IEmailService> EmailService, Mock<IApplicationDbContext> Context)
        CreateProcessor(List<OutboxEmailJob> claimedJobs, TimeSpan? heartbeatInterval = null)
    {
        var emailService = new Mock<IEmailService>();
        var context = new Mock<IApplicationDbContext>();
        context.Setup(c => c.ClaimPendingOutboxJobsAsync(It.IsAny<string>(), It.IsAny<int>(),
                It.IsAny<TimeSpan>(), It.IsAny<DateTimeOffset>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(claimedJobs);
        context.Setup(c => c.HeartbeatOutboxClaimsAsync(It.IsAny<string>(), It.IsAny<DateTimeOffset>(),
                It.IsAny<CancellationToken>()))
            .ReturnsAsync(claimedJobs.Count);
        context.Setup(c => c.ReleaseOutboxClaimsAsync(It.IsAny<string>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(claimedJobs.Count);
        context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);

        var serviceProvider = new Mock<IServiceProvider>();
        serviceProvider.Setup(sp => sp.GetService(typeof(IApplicationDbContext))).Returns(context.Object);
        serviceProvider.Setup(sp => sp.GetService(typeof(IEmailService))).Returns(emailService.Object);

        var serviceScope = new Mock<IServiceScope>();
        serviceScope.SetupGet(s => s.ServiceProvider).Returns(serviceProvider.Object);

        var scopeFactory = new Mock<IServiceScopeFactory>();
        scopeFactory.Setup(f => f.CreateScope()).Returns(serviceScope.Object);

        var processor = new OutboxEmailProcessor(
            scopeFactory.Object,
            NullLogger<OutboxEmailProcessor>.Instance,
            heartbeatInterval ?? TimeSpan.FromSeconds(30));
        return (processor, emailService, context);
    }
}
