using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiFeedback.Commands.EvaluateSubmissionEssayAi;
using Helix.Infrastructure.Services;
using MediatR;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging.Abstractions;
using Moq;

namespace Helix.UnitTests.Services;

public class WorkerHeartbeatTests
{
    private static readonly DateTime Noon = new(2026, 12, 4, 12, 0, 0, DateTimeKind.Utc);

    private sealed class Clock : IDateTimeService
    {
        public DateTime UtcNow { get; set; } = Noon;
    }

    [Fact]
    public void Read_ListsEveryWorker_AndMarksTheOnesThisHostDoesNotRun()
    {
        var heartbeat = new WorkerHeartbeat(new ServiceCollection().BuildServiceProvider(), new Clock());

        var states = heartbeat.Read();

        Assert.Equal(WorkerHeartbeat.Workers.Select(w => w.Key), states.Select(s => s.Key));
        Assert.All(states, s => Assert.False(s.Registered));
        Assert.All(states, s => Assert.False(s.Running));
    }

    [Fact]
    public void CompletedAndFailed_KeepTheLatestRoundAndCountFailuresInARow()
    {
        var clock = new Clock();
        var heartbeat = new WorkerHeartbeat(new ServiceCollection().BuildServiceProvider(), clock);

        heartbeat.Failed(WorkerHeartbeat.Email, new TimeoutException("smtp.example.com did not answer"));
        clock.UtcNow = Noon.AddSeconds(10);
        heartbeat.Failed(WorkerHeartbeat.Email, new InvalidOperationException("boom"));
        var failing = Email(heartbeat);

        Assert.Equal(2, failing.ConsecutiveFailures);
        // The type only: messages can carry addresses or other personal data.
        Assert.Equal(nameof(InvalidOperationException), failing.LastFailureType);
        Assert.Equal(new DateTimeOffset(Noon.AddSeconds(10)), failing.LastFailureAt);

        clock.UtcNow = Noon.AddSeconds(20);
        heartbeat.Completed(WorkerHeartbeat.Email);
        var recovered = Email(heartbeat);

        Assert.Equal(0, recovered.ConsecutiveFailures);
        Assert.Equal(new DateTimeOffset(Noon.AddSeconds(20)), recovered.LastLoopAt);
        Assert.Equal(new DateTimeOffset(Noon.AddSeconds(10)), recovered.LastFailureAt);
        Assert.Equal(TimeSpan.FromSeconds(10), recovered.LoopInterval);
    }

    [Fact]
    public async Task Read_SeesWhetherARegisteredWorkersTaskIsStillRunning()
    {
        var services = new ServiceCollection();
        var scopes = new ServiceCollection().BuildServiceProvider().GetRequiredService<IServiceScopeFactory>();
        var worker = new AttendanceExportWorker(scopes, NullLogger<AttendanceExportWorker>.Instance);
        services.AddSingleton<IHostedService>(worker);
        var heartbeat = new WorkerHeartbeat(services.BuildServiceProvider(), new Clock());

        await worker.StartAsync(CancellationToken.None);
        var running = heartbeat.Read().Single(s => s.Key == WorkerHeartbeat.AttendanceExport);
        await worker.StopAsync(CancellationToken.None);
        var stopped = heartbeat.Read().Single(s => s.Key == WorkerHeartbeat.AttendanceExport);

        Assert.True(running.Registered);
        Assert.True(running.Running);
        Assert.True(stopped.Registered);
        Assert.False(stopped.Running);
        Assert.Null(stopped.StoppedWith);
    }

    [Fact]
    public async Task Worker_ReportsItsRoundsToTheHeartbeat()
    {
        // The scope has no mediator, so every round fails; the worker must say so instead of going quiet.
        var clock = new Clock();
        var heartbeat = new WorkerHeartbeat(new ServiceCollection().BuildServiceProvider(), clock);
        var scopes = new ServiceCollection().BuildServiceProvider().GetRequiredService<IServiceScopeFactory>();
        var worker = new AttendanceFinalizationWorker(scopes, NullLogger<AttendanceFinalizationWorker>.Instance, heartbeat);

        await worker.StartAsync(CancellationToken.None);
        var deadline = DateTime.UtcNow.AddSeconds(5);
        while (Finalization(heartbeat).LastLoopAt is null && DateTime.UtcNow < deadline)
            await Task.Delay(20);
        await worker.StopAsync(CancellationToken.None);

        var state = Finalization(heartbeat);
        Assert.NotNull(state.LastLoopAt);
        Assert.Equal(1, state.ConsecutiveFailures);
        Assert.Equal(nameof(InvalidOperationException), state.LastFailureType);
    }

    [Fact]
    public async Task AiFeedbackWorker_ReportsEachSubmission_WhileItsQueueIsStillFull()
    {
        // A queue longer than the silence limit must not read as a silent worker.
        var heartbeat = new WorkerHeartbeat(new ServiceCollection().BuildServiceProvider(), new Clock());
        var atSecondClaim = new TaskCompletionSource<DateTimeOffset?>(TaskCreationOptions.RunContinuationsAsynchronously);
        var claims = 0;
        var context = new Mock<IApplicationDbContext>();
        context.Setup(c => c.ClaimPendingSubmissionAiFeedbacksAsync(It.IsAny<string>(), It.IsAny<int>(),
                It.IsAny<TimeSpan>(), It.IsAny<DateTimeOffset>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(() =>
            {
                if (++claims == 2)
                    atSecondClaim.TrySetResult(heartbeat.Read().Single(s => s.Key == WorkerHeartbeat.AiFeedback).LastLoopAt);
                return claims <= 2 ? [7L] : [];
            });
        var mediator = new Mock<IMediator>();
        mediator.Setup(m => m.Send(It.IsAny<EvaluateSubmissionEssayAiCommand>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(true);
        var notifier = new Mock<ISubmissionAiFeedbackNotifier>();
        notifier.Setup(n => n.WaitForNotificationAsync(It.IsAny<TimeSpan>(), It.IsAny<CancellationToken>()))
            .Returns((TimeSpan wait, CancellationToken token) => Task.Delay(wait, token));
        var services = new ServiceCollection();
        services.AddScoped(_ => context.Object);
        services.AddSingleton(mediator.Object);
        var worker = new SubmissionAiFeedbackWorker(services.BuildServiceProvider().GetRequiredService<IServiceScopeFactory>(),
            notifier.Object, NullLogger<SubmissionAiFeedbackWorker>.Instance, heartbeat);

        await worker.StartAsync(CancellationToken.None);
        var seen = await atSecondClaim.Task.WaitAsync(TimeSpan.FromSeconds(5));
        await worker.StopAsync(CancellationToken.None);

        Assert.NotNull(seen);
    }

    [Fact]
    public void Workers_CoverEveryBackgroundServiceInTheInfrastructure()
    {
        var all = typeof(WorkerHeartbeat).Assembly.GetTypes()
            .Where(t => t is { IsClass: true, IsAbstract: false } && typeof(BackgroundService).IsAssignableFrom(t))
            .ToHashSet();

        Assert.Equal(all.OrderBy(t => t.Name), WorkerHeartbeat.Workers.Select(w => w.Type).OrderBy(t => t.Name));
    }

    private static WorkerHealthState Email(WorkerHeartbeat heartbeat) =>
        heartbeat.Read().Single(s => s.Key == WorkerHeartbeat.Email);

    private static WorkerHealthState Finalization(WorkerHeartbeat heartbeat) =>
        heartbeat.Read().Single(s => s.Key == WorkerHeartbeat.AttendanceFinalization);
}
