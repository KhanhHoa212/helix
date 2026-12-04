using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.Infrastructure.Options;
using Helix.Infrastructure.Services;
using Helix.Infrastructure.Services.AiUsage;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using Moq;

namespace Helix.UnitTests.Services.AiUsage;

public class AiUsageWriterTests
{
    private sealed class Fixture
    {
        public AiUsageQueue Queue { get; } = new();
        public List<AiUsageEvent> Saved { get; } = [];
        public int SaveCalls;
        public int FailFirstSaves;
        public AiUsageWriter Writer { get; }

        public int UsageSetReads;
        public WorkerHeartbeat Heartbeat { get; }

        public Fixture(int failFirstSaves = 0, TimeSpan? flushInterval = null, AiUsageOptions? usageOptions = null,
            TimeSpan? firstRetentionDelay = null)
        {
            FailFirstSaves = failFirstSaves;
            var pending = new List<AiUsageEvent>();
            var set = new Mock<DbSet<AiUsageEvent>>();
            set.Setup(s => s.AddRange(It.IsAny<IEnumerable<AiUsageEvent>>()))
                .Callback<IEnumerable<AiUsageEvent>>(events => pending.AddRange(events));
            var db = new Mock<IApplicationDbContext>();
            db.SetupGet(d => d.AiUsageEvents).Returns(() => { Interlocked.Increment(ref UsageSetReads); return set.Object; });
            db.Setup(d => d.SaveChangesAsync(It.IsAny<CancellationToken>())).Returns(() =>
            {
                var call = Interlocked.Increment(ref SaveCalls);
                if (call <= FailFirstSaves) { pending.Clear(); throw new InvalidOperationException("database down"); }
                lock (Saved) { Saved.AddRange(pending); }
                pending.Clear();
                return Task.FromResult(1);
            });

            var clock = new Mock<IDateTimeService>();
            clock.SetupGet(c => c.UtcNow).Returns(AiUsageTestKit.FixedNow);
            var services = new ServiceCollection();
            services.AddSingleton(db.Object);
            var provider = services.BuildServiceProvider();
            Heartbeat = new WorkerHeartbeat(new ServiceCollection().BuildServiceProvider(), clock.Object);
            Writer = new AiUsageWriter(Queue, provider.GetRequiredService<IServiceScopeFactory>(),
                Options.Create(usageOptions ?? new AiUsageOptions()), clock.Object, NullLogger<AiUsageWriter>.Instance,
                flushInterval: flushInterval ?? TimeSpan.FromMilliseconds(20), firstRetentionDelay: firstRetentionDelay,
                heartbeat: Heartbeat);
        }

        public int SavedCount { get { lock (Saved) return Saved.Count; } }
    }

    private static AiUsageEvent Event(long userId) => new()
    {
        Feature = AiFeature.CatalogReview, Outcome = AiUsageOutcome.Succeeded, UserId = userId, Requests = 1
    };

    private static async Task WaitUntil(Func<bool> condition)
    {
        var deadline = DateTime.UtcNow.AddSeconds(5);
        while (!condition() && DateTime.UtcNow < deadline) await Task.Delay(10);
    }

    [Fact]
    public async Task Writer_SaveFails_LogsAndKeepsRunning()
    {
        var f = new Fixture(failFirstSaves: 1);
        await f.Writer.StartAsync(CancellationToken.None);

        f.Queue.TryEnqueue(Event(1));
        await WaitUntil(() => f.SaveCalls >= 1);
        f.Queue.TryEnqueue(Event(2));
        await WaitUntil(() => f.SavedCount == 1);
        await f.Writer.StopAsync(CancellationToken.None);

        Assert.Equal(1, f.SavedCount);
        Assert.Equal(2, f.Saved[0].UserId); // the failed batch is dropped, the next one is saved
    }

    private static WorkerHealthState AiUsageState(WorkerHeartbeat heartbeat) =>
        heartbeat.Read().Single(s => s.Key == WorkerHeartbeat.AiUsage);

    [Fact]
    public async Task Writer_BatchSaved_ReportsCompletedToTheHeartbeat()
    {
        var f = new Fixture();
        await f.Writer.StartAsync(CancellationToken.None);

        f.Queue.TryEnqueue(Event(1));
        await WaitUntil(() => f.SavedCount == 1);
        await f.Writer.StopAsync(CancellationToken.None);

        var state = AiUsageState(f.Heartbeat);
        Assert.NotNull(state.LastLoopAt);
        Assert.Equal(0, state.ConsecutiveFailures);
        Assert.Null(state.LastFailureType);
    }

    [Fact]
    public async Task Writer_NothingQueued_ReportsNothingToTheHeartbeat()
    {
        var f = new Fixture(usageOptions: new AiUsageOptions { PurgeEnabled = false });
        await f.Writer.StartAsync(CancellationToken.None);
        await Task.Delay(100);
        await f.Writer.StopAsync(CancellationToken.None);

        Assert.Null(AiUsageState(f.Heartbeat).LastLoopAt);
    }

    [Fact]
    public async Task Writer_SaveFails_ReportsFailedToTheHeartbeat()
    {
        var f = new Fixture(failFirstSaves: 1);
        await f.Writer.StartAsync(CancellationToken.None);

        f.Queue.TryEnqueue(Event(1));
        await WaitUntil(() => f.SaveCalls >= 1);
        await f.Writer.StopAsync(CancellationToken.None);

        var state = AiUsageState(f.Heartbeat);
        Assert.Equal(1, state.ConsecutiveFailures);
        Assert.Equal(nameof(InvalidOperationException), state.LastFailureType);
    }

    [Fact]
    public async Task PurgeExpiredAsync_Fails_ReportsFailedToTheHeartbeat()
    {
        var f = new Fixture();

        await f.Writer.PurgeExpiredAsync(CancellationToken.None); // the mocked set cannot run a query, so the purge throws

        var state = AiUsageState(f.Heartbeat);
        Assert.Equal(1, state.ConsecutiveFailures);
        Assert.NotNull(state.LastFailureType);
    }

    [Fact]
    public async Task Writer_Stop_DrainsQueuedEvents()
    {
        // A long flush window: the events are still waiting in the writer's batch when shutdown starts.
        var f = new Fixture(flushInterval: TimeSpan.FromHours(1));
        await f.Writer.StartAsync(CancellationToken.None);
        for (var i = 1; i <= 3; i++) f.Queue.TryEnqueue(Event(i));
        await WaitUntil(() => f.Queue.Reader.Count == 0);
        Assert.Equal(0, f.SavedCount);

        await f.Writer.StopAsync(CancellationToken.None);

        Assert.Equal(3, f.SavedCount);
    }

    [Fact]
    public async Task Writer_ManyEvents_SavedInBatchesOfAtMost200()
    {
        var f = new Fixture();
        for (var i = 1; i <= 450; i++) f.Queue.TryEnqueue(Event(i));

        await f.Writer.StartAsync(CancellationToken.None);
        await WaitUntil(() => f.SavedCount == 450);
        await f.Writer.StopAsync(CancellationToken.None);

        Assert.Equal(450, f.SavedCount);
        Assert.True(f.SaveCalls >= 3);
    }

    [Fact]
    public async Task Writer_BackgroundJobsDisabled_DoesNotPurge()
    {
        var f = new Fixture(usageOptions: new AiUsageOptions { PurgeEnabled = false }, firstRetentionDelay: TimeSpan.FromMilliseconds(10));

        await f.Writer.StartAsync(CancellationToken.None);
        await Task.Delay(300);
        await f.Writer.StopAsync(CancellationToken.None);

        Assert.Equal(0, f.UsageSetReads); // the purge is the only reader of the table when nothing was queued
    }

    [Fact]
    public async Task Writer_BackgroundJobsEnabled_PurgesAfterTheFirstDelay()
    {
        var f = new Fixture(usageOptions: new AiUsageOptions { PurgeEnabled = true }, firstRetentionDelay: TimeSpan.FromMilliseconds(10));

        await f.Writer.StartAsync(CancellationToken.None);
        await WaitUntil(() => f.UsageSetReads > 0);
        await f.Writer.StopAsync(CancellationToken.None);

        Assert.True(f.UsageSetReads > 0);
    }

    [Theory]
    [InlineData(1, 30)]
    [InlineData(29, 30)]
    [InlineData(30, 30)]
    [InlineData(400, 400)]
    public void RetentionCutoff_BelowTheMinimum_IsRaisedToThirtyDays(int configuredDays, int effectiveDays)
    {
        var cutoff = AiUsageWriter.RetentionCutoff(AiUsageTestKit.FixedNow, configuredDays);

        Assert.Equal(new DateTimeOffset(AiUsageTestKit.FixedNow, TimeSpan.Zero) - TimeSpan.FromDays(effectiveDays), cutoff);
    }
}
