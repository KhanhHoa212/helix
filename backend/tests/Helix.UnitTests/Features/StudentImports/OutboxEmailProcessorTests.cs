using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.Infrastructure.Services;
using Helix.UnitTests.TestSupport;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Moq;

namespace Helix.UnitTests.Features.StudentImports;

public class OutboxEmailProcessorTests
{
    [Fact]
    public async Task ProcessPendingJobs_WhenPendingJobExists_SendsEmailAndMarksAsSent()
    {
        var job = new OutboxEmailJob
        {
            Id = 1,
            ToEmail = "student@example.com",
            Subject = "Welcome",
            Body = "Welcome to Helix",
            Status = OutboxEmailStatus.Pending,
            RetryCount = 0
        };
        var (processor, emailService, _) = CreateProcessor([job]);

        var count = await processor.ProcessPendingJobsAsync();

        Assert.Equal(1, count);
        Assert.Equal(OutboxEmailStatus.Sent, job.Status);
        Assert.NotNull(job.SentAt);
        Assert.Null(job.LastError);
        emailService.Verify(service => service.SendEmailAsync(
            "student@example.com", "Welcome", "Welcome to Helix", It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task ProcessPendingJobs_WhenEmailSendFails_IncrementsRetryCountAndKeepsPending()
    {
        var job = new OutboxEmailJob
        {
            Id = 1,
            ToEmail = "student@example.com",
            Subject = "Welcome",
            Body = "Welcome to Helix",
            Status = OutboxEmailStatus.Pending,
            RetryCount = 0
        };
        var (processor, emailService, _) = CreateProcessor([job]);
        emailService.Setup(service => service.SendEmailAsync(
            It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<CancellationToken>()))
            .ThrowsAsync(new InvalidOperationException("SMTP connection timeout"));

        var count = await processor.ProcessPendingJobsAsync();

        Assert.Equal(1, count);
        Assert.Equal(OutboxEmailStatus.Pending, job.Status);
        Assert.Equal(1, job.RetryCount);
        Assert.Equal("SMTP connection timeout", job.LastError);
        Assert.Null(job.SentAt);
    }

    [Fact]
    public async Task ProcessPendingJobs_WhenEmailFails3Times_MarksAsFailed()
    {
        var job = new OutboxEmailJob
        {
            Id = 1,
            ToEmail = "student@example.com",
            Subject = "Welcome",
            Body = "Welcome to Helix",
            Status = OutboxEmailStatus.Pending,
            RetryCount = 2, // Already failed twice
            UpdatedAt = DateTimeOffset.UtcNow.AddMinutes(-10)
        };
        var (processor, emailService, _) = CreateProcessor([job]);
        emailService.Setup(service => service.SendEmailAsync(
            It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<CancellationToken>()))
            .ThrowsAsync(new InvalidOperationException("Fatal SMTP rejection"));

        var count = await processor.ProcessPendingJobsAsync();

        Assert.Equal(1, count);
        Assert.Equal(OutboxEmailStatus.Failed, job.Status);
        Assert.Equal(3, job.RetryCount);
        Assert.Equal("Fatal SMTP rejection", job.LastError);
    }

    [Fact]
    public async Task ProcessPendingJobs_WhenNoPendingJobs_ReturnsZero()
    {
        var job = new OutboxEmailJob
        {
            Id = 1,
            ToEmail = "student@example.com",
            Subject = "Welcome",
            Body = "Welcome to Helix",
            Status = OutboxEmailStatus.Sent
        };
        var (processor, emailService, _) = CreateProcessor([job]);

        var count = await processor.ProcessPendingJobsAsync();

        Assert.Equal(0, count);
        emailService.Verify(service => service.SendEmailAsync(
            It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task ProcessPendingJobs_WhenJobRetriedRecently_SkipsUntilBackoffElapses()
    {
        var job = new OutboxEmailJob
        {
            Id = 1,
            ToEmail = "student@example.com",
            Subject = "Welcome",
            Body = "Welcome to Helix",
            Status = OutboxEmailStatus.Pending,
            RetryCount = 1,
            UpdatedAt = DateTimeOffset.UtcNow.AddSeconds(-30)
        };
        var (processor, emailService, _) = CreateProcessor([job]);

        var count = await processor.ProcessPendingJobsAsync();

        Assert.Equal(0, count);
        Assert.Equal(1, job.RetryCount);
        emailService.Verify(service => service.SendEmailAsync(
            It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task ProcessPendingJobs_WhenBackoffElapsed_ProcessesRetriedJob()
    {
        var job = new OutboxEmailJob
        {
            Id = 1,
            ToEmail = "student@example.com",
            Subject = "Welcome",
            Body = "Welcome to Helix",
            Status = OutboxEmailStatus.Pending,
            RetryCount = 2,
            UpdatedAt = DateTimeOffset.UtcNow.AddMinutes(-10)
        };
        var (processor, emailService, _) = CreateProcessor([job]);

        var count = await processor.ProcessPendingJobsAsync();

        Assert.Equal(1, count);
        Assert.Equal(OutboxEmailStatus.Sent, job.Status);
        emailService.Verify(service => service.SendEmailAsync(
            "student@example.com", "Welcome", "Welcome to Helix", It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task ProcessPendingJobs_WhenShutdownCancelsMidBatch_PersistsAlreadySentJobsWithUncancelledToken()
    {
        // Arrange — the second send is aborted by a shutdown signal after the first
        // email already went out; the first job's Sent mark must not be lost.
        var jobs = new List<OutboxEmailJob>
        {
            new()
            {
                Id = 1, ToEmail = "a@example.com", Subject = "Hi", Body = "Hi",
                Status = OutboxEmailStatus.Pending, RetryCount = 0,
                CreatedAt = DateTimeOffset.UtcNow.AddMinutes(-1), UpdatedAt = DateTimeOffset.UtcNow.AddMinutes(-1)
            },
            new()
            {
                Id = 2, ToEmail = "b@example.com", Subject = "Hi", Body = "Hi",
                Status = OutboxEmailStatus.Pending, RetryCount = 0,
                CreatedAt = DateTimeOffset.UtcNow, UpdatedAt = DateTimeOffset.UtcNow.AddMinutes(-1)
            }
        };
        var (processor, emailService, context) = CreateProcessor(jobs);
        using var cts = new CancellationTokenSource();
        emailService.Setup(service => service.SendEmailAsync(
                "b@example.com", It.IsAny<string>(), It.IsAny<string>(), It.IsAny<CancellationToken>()))
            .Callback(() => cts.Cancel())
            .ThrowsAsync(new OperationCanceledException());

        // Act
        await Assert.ThrowsAsync<OperationCanceledException>(() => processor.ProcessPendingJobsAsync(cts.Token));

        // Assert — job #1 stays Sent (not re-sent on restart); the persist must not use
        // the cancelled token, otherwise the finally-save itself would throw.
        Assert.Equal(OutboxEmailStatus.Sent, jobs[0].Status);
        Assert.Equal(OutboxEmailStatus.Pending, jobs[1].Status);
        context.Verify(c => c.SaveChangesAsync(It.Is<CancellationToken>(token => !token.IsCancellationRequested)), Times.Once);
    }

    [Fact]
    public async Task ProcessPendingJobs_WhenBatchSucceeds_PersistsOnceForWholeBatch()
    {
        var jobs = new List<OutboxEmailJob>
        {
            new() { Id = 1, ToEmail = "a@example.com", Subject = "Hi", Body = "Hi", Status = OutboxEmailStatus.Pending },
            new() { Id = 2, ToEmail = "b@example.com", Subject = "Hi", Body = "Hi", Status = OutboxEmailStatus.Pending }
        };
        var (processor, _, context) = CreateProcessor(jobs);

        var count = await processor.ProcessPendingJobsAsync();

        Assert.Equal(2, count);
        Assert.All(jobs, job => Assert.Equal(OutboxEmailStatus.Sent, job.Status));
        context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task ProcessPendingJobs_WhenBackoffJobsFillBatch_NewJobsAreNotBlockedBehindThem()
    {
        // Arrange — 100 old jobs waiting for backoff + 1 fresh job behind them.
        // Without RetryCount-first ordering, Take(100) would grab only the old
        // jobs and the fresh mail would starve (head-of-line blocking).
        var jobs = Enumerable.Range(1, 100).Select(i => new OutboxEmailJob
        {
            Id = i,
            ToEmail = $"old{i}@example.com",
            Subject = "Old",
            Body = "Old",
            Status = OutboxEmailStatus.Pending,
            RetryCount = 1,
            CreatedAt = DateTimeOffset.UtcNow.AddMinutes(-10),
            UpdatedAt = DateTimeOffset.UtcNow
        }).ToList();
        var fresh = new OutboxEmailJob
        {
            Id = 101,
            ToEmail = "fresh@example.com",
            Subject = "Fresh",
            Body = "Fresh",
            Status = OutboxEmailStatus.Pending,
            RetryCount = 0,
            CreatedAt = DateTimeOffset.UtcNow,
            UpdatedAt = DateTimeOffset.UtcNow.AddMinutes(-1)
        };
        jobs.Add(fresh);
        var (processor, emailService, _) = CreateProcessor(jobs);

        // Act
        var count = await processor.ProcessPendingJobsAsync();

        // Assert — fresh mail goes through despite the backoff backlog.
        Assert.Equal(1, count);
        Assert.Equal(OutboxEmailStatus.Sent, fresh.Status);
        emailService.Verify(service => service.SendEmailAsync(
            "fresh@example.com", "Fresh", "Fresh", It.IsAny<CancellationToken>()), Times.Once);
        emailService.Verify(service => service.SendEmailAsync(
            It.Is<string>(to => to.StartsWith("old")), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Theory]
    [InlineData(0, 0, true)]
    [InlineData(1, 0, false)]
    [InlineData(1, 2, true)]
    [InlineData(2, 4, false)]
    [InlineData(2, 6, true)]
    public void IsDue_FollowsRetryBackoffSchedule(int retryCount, int minutesSinceAttempt, bool expected)
    {
        var job = new OutboxEmailJob
        {
            RetryCount = retryCount,
            UpdatedAt = DateTimeOffset.UtcNow.AddMinutes(-minutesSinceAttempt)
        };

        Assert.Equal(expected, OutboxEmailProcessor.IsDue(job, DateTimeOffset.UtcNow));
    }

    private static (OutboxEmailProcessor Processor, Mock<IEmailService> EmailService, Mock<IApplicationDbContext> Context)
        CreateProcessor(List<OutboxEmailJob> jobs)
    {
        var emailService = new Mock<IEmailService>();
        var context = new Mock<IApplicationDbContext>();
        var outboxSet = MockDbSetFactory.Create(jobs);
        context.SetupGet(c => c.OutboxEmailJobs).Returns(outboxSet.Object);
        context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);

        var serviceProvider = new Mock<IServiceProvider>();
        serviceProvider.Setup(sp => sp.GetService(typeof(IApplicationDbContext))).Returns(context.Object);
        serviceProvider.Setup(sp => sp.GetService(typeof(IEmailService))).Returns(emailService.Object);

        var serviceScope = new Mock<IServiceScope>();
        serviceScope.SetupGet(s => s.ServiceProvider).Returns(serviceProvider.Object);

        var scopeFactory = new Mock<IServiceScopeFactory>();
        scopeFactory.Setup(f => f.CreateScope()).Returns(serviceScope.Object);

        var processor = new OutboxEmailProcessor(scopeFactory.Object, NullLogger<OutboxEmailProcessor>.Instance);
        return (processor, emailService, context);
    }
}
