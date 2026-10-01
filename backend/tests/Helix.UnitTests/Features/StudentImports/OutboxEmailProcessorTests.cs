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
            RetryCount = 2 // Already failed twice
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
