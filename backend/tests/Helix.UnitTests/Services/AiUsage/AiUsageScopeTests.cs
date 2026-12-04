using Helix.Domain.Common;
using Helix.Domain.Enums;
using Helix.Infrastructure.Services.AiUsage;

namespace Helix.UnitTests.Services.AiUsage;

public class AiUsageScopeTests
{
    [Fact]
    public void Dispose_AfterSucceeded_EnqueuesOneSucceededEvent()
    {
        var kit = new AiUsageTestKit();
        var scope = kit.Tracker.Begin(AiFeature.CatalogReview, CancellationToken.None);
        for (var i = 0; i < 2; i++)
        {
            scope.RequestStarted("m1");
            scope.RecordRequest("m1", 200, AiRequestFailure.None, false);
            scope.AddTokens(100, 20, 5);
        }
        scope.Succeeded();
        scope.Dispose();

        var e = kit.Single();
        Assert.Equal(AiUsageOutcome.Succeeded, e.Outcome);
        Assert.Equal(AiFeature.CatalogReview, e.Feature);
        Assert.Equal(2, e.Requests);
        Assert.Equal(200, e.InputTokens);
        Assert.Equal(40, e.OutputTokens);
        Assert.Equal(10, e.ThinkingTokens);
        Assert.Equal("m1", e.Model);
        Assert.False(e.UsedFallbackModel);
        Assert.Null(e.ErrorCode);
        Assert.Equal(new DateTimeOffset(AiUsageTestKit.FixedNow, TimeSpan.Zero), e.OccurredAt);
        Assert.Equal(new DateOnly(2026, 12, 5), e.LocalDay); // 20:30 UTC is 03:30 on the 5th in Vietnam
    }

    [Fact]
    public void Dispose_FallbackModelAnswered_SetsFallbackAndLastSuccessfulModel()
    {
        var kit = new AiUsageTestKit();
        var scope = kit.Tracker.Begin(AiFeature.PlacementFeedback, CancellationToken.None);
        scope.RequestStarted("m1");
        scope.RecordRequest("m1", 503, AiRequestFailure.HttpStatus, false);
        scope.RequestStarted("m2");
        scope.RecordRequest("m2", 200, AiRequestFailure.None, false);
        scope.Succeeded();
        scope.Dispose();

        var e = kit.Single();
        Assert.Equal("m2", e.Model);
        Assert.True(e.UsedFallbackModel);
        Assert.Equal(2, e.Requests);
    }

    [Fact]
    public void Dispose_LastRequestFailedAfterSuccess_ModelIsLastSuccessful()
    {
        var kit = new AiUsageTestKit();
        var scope = kit.Tracker.Begin(AiFeature.AcademicAssistant, CancellationToken.None);
        scope.RequestStarted("m1");
        scope.RecordRequest("m1", 200, AiRequestFailure.None, false);
        scope.RequestStarted("m2");
        scope.RecordRequest("m2", 500, AiRequestFailure.HttpStatus, false);
        scope.Failed();
        scope.Dispose();

        var e = kit.Single();
        Assert.Equal("m1", e.Model);
        Assert.Equal(AiUsageErrorCodes.Unavailable, e.ErrorCode);
    }

    [Fact]
    public void RequestStarted_NeverCompleted_StillCounted()
    {
        var kit = new AiUsageTestKit();
        var scope = kit.Tracker.Begin(AiFeature.PracticeConversation, CancellationToken.None);
        scope.RequestStarted("m1");
        scope.RequestStarted("m1");
        scope.RecordRequest("m1", 200, AiRequestFailure.None, false);
        scope.Succeeded();
        scope.Dispose();

        var e = kit.Single();
        Assert.Equal(2, e.Requests);
        Assert.Equal("m1", e.Model);
    }

    [Fact]
    public void Calls_AfterDispose_AreIgnored()
    {
        var kit = new AiUsageTestKit();
        var scope = kit.Tracker.Begin(AiFeature.ListeningQuiz, CancellationToken.None);
        scope.RequestStarted("m1");
        scope.Succeeded();
        scope.Dispose();

        scope.RequestStarted("m2");
        scope.RecordRequest("m2", 500, AiRequestFailure.HttpStatus, false);
        scope.AddTokens(9, 9, 9);
        scope.Failed("X");

        var e = kit.Single();
        Assert.Equal(1, e.Requests);
        Assert.Equal(AiUsageOutcome.Succeeded, e.Outcome);
        Assert.Null(e.InputTokens);
        Assert.Empty(kit.Drain());
    }

    [Fact]
    public void Dispose_CallerCanceled_RecordsCanceledEvenIfFailedWasMarked()
    {
        var kit = new AiUsageTestKit();
        using var cts = new CancellationTokenSource();
        var scope = kit.Tracker.Begin(AiFeature.ExerciseExtraction, cts.Token);
        scope.RequestStarted("m1");
        cts.Cancel();
        scope.Failed(new OperationCanceledException());
        scope.Dispose();

        var e = kit.Single();
        Assert.Equal(AiUsageOutcome.Canceled, e.Outcome);
        Assert.Null(e.ErrorCode);
    }

    [Fact]
    public void Dispose_FailedWithTimeoutWhileCallerWaiting_RecordsFailedTimeout()
    {
        var kit = new AiUsageTestKit();
        var scope = kit.Tracker.Begin(AiFeature.ExerciseExtraction, CancellationToken.None);
        scope.RequestStarted("m1");
        scope.Failed(new TaskCanceledException());
        scope.Dispose();

        var e = kit.Single();
        Assert.Equal(AiUsageOutcome.Failed, e.Outcome);
        Assert.Equal(AiUsageErrorCodes.Timeout, e.ErrorCode);
    }

    [Fact]
    public void Dispose_NotMarked_RecordsFailed()
    {
        var kit = new AiUsageTestKit();
        kit.Tracker.Begin(AiFeature.SkillWorkout, CancellationToken.None).Dispose();

        var e = kit.Single();
        Assert.Equal(AiUsageOutcome.Failed, e.Outcome);
        Assert.Equal("AI_NOT_SENT", e.ErrorCode);
        Assert.Equal(0, e.Requests);
    }

    [Fact]
    public void Dispose_SucceededWithoutRequests_EnqueuesNothing()
    {
        var kit = new AiUsageTestKit();
        var scope = kit.Tracker.Begin(AiFeature.SkillWorkout, CancellationToken.None);
        scope.Succeeded();
        scope.Dispose();

        Assert.Empty(kit.Drain());
    }

    [Fact]
    public void Dispose_CanceledWithoutRequests_EnqueuesNothing()
    {
        var kit = new AiUsageTestKit();
        using var cts = new CancellationTokenSource();
        var scope = kit.Tracker.Begin(AiFeature.SkillWorkout, cts.Token);
        cts.Cancel();
        scope.Dispose();

        Assert.Empty(kit.Drain());
    }

    [Fact]
    public void Dispose_Twice_EnqueuesOnce()
    {
        var kit = new AiUsageTestKit();
        var scope = kit.Tracker.Begin(AiFeature.SkillWorkout, CancellationToken.None);
        scope.RequestStarted("m1");
        scope.Succeeded();
        scope.Dispose();
        scope.Dispose();

        Assert.Single(kit.Drain());
    }

    [Fact]
    public void RecordRequest_FromParallelThreads_SumsExactly()
    {
        var kit = new AiUsageTestKit();
        var scope = kit.Tracker.Begin(AiFeature.CatalogReview, CancellationToken.None);
        Parallel.For(0, 1000, _ =>
        {
            scope.RequestStarted("m1");
            scope.RecordRequest("m1", 200, AiRequestFailure.None, false);
            scope.AddTokens(1, 1, 1);
        });
        scope.Succeeded();
        scope.Dispose();

        var e = kit.Single();
        Assert.Equal(1000, e.Requests);
        Assert.Equal(1000, e.InputTokens);
        Assert.Equal(1000, e.OutputTokens);
        Assert.Equal(1000, e.ThinkingTokens);
    }

    [Fact]
    public void Current_InsideScope_IsScope_AndRestoredAfterDispose()
    {
        var kit = new AiUsageTestKit();
        Assert.Null(AiUsageScope.Current);
        var outer = kit.Tracker.Begin(AiFeature.CatalogReview, CancellationToken.None);
        Assert.Same(outer, AiUsageScope.Current);
        var inner = kit.Tracker.Begin(AiFeature.CatalogGeneration, CancellationToken.None);
        Assert.Same(inner, AiUsageScope.Current);
        inner.Dispose();
        Assert.Same(outer, AiUsageScope.Current);
        outer.Dispose();
        Assert.Null(AiUsageScope.Current);
    }

    [Fact]
    public void Dispose_NoTokens_LeavesTokenColumnsNull()
    {
        var kit = new AiUsageTestKit();
        var scope = kit.Tracker.Begin(AiFeature.CatalogReview, CancellationToken.None);
        scope.RequestStarted("m1");
        scope.RecordRequest("m1", 200, AiRequestFailure.None, false);
        scope.AddTokens(null, null, null);
        scope.Succeeded();
        scope.Dispose();

        var e = kit.Single();
        Assert.Null(e.InputTokens);
        Assert.Null(e.OutputTokens);
        Assert.Null(e.ThinkingTokens);
    }

    [Fact]
    public void Dispose_MoreThanShortMaxRequests_CapsRequests()
    {
        var kit = new AiUsageTestKit();
        var scope = kit.Tracker.Begin(AiFeature.CatalogReview, CancellationToken.None);
        for (var i = 0; i < short.MaxValue + 5; i++) scope.RequestStarted("m1");
        scope.Succeeded();
        scope.Dispose();

        Assert.Equal(short.MaxValue, kit.Single().Requests);
    }

    [Fact]
    public void Queue_WhenFull_DropsAndCounts()
    {
        var queue = new AiUsageQueue();
        for (var i = 0; i < 5003; i++) queue.TryEnqueue(new Helix.Domain.Entities.AiUsageEvent());

        Assert.Equal(3, queue.TakeDroppedCount());
        Assert.Equal(0, queue.TakeDroppedCount());
    }

    [Fact]
    public void Dispose_SucceededThenCallerCancelled_StaysSucceeded()
    {
        var kit = new AiUsageTestKit();
        using var cts = new CancellationTokenSource();
        var scope = kit.Tracker.Begin(AiFeature.CatalogReview, cts.Token);
        scope.RequestStarted("m1");
        scope.RecordRequest("m1", 200, AiRequestFailure.None, false);
        scope.Succeeded();
        cts.Cancel();
        scope.Dispose();

        Assert.Equal(AiUsageOutcome.Succeeded, kit.Single().Outcome);
    }

    [Fact]
    public void Dispose_FailedAndCallerCancelled_IsCanceled()
    {
        var kit = new AiUsageTestKit();
        using var cts = new CancellationTokenSource();
        var scope = kit.Tracker.Begin(AiFeature.CatalogReview, cts.Token);
        scope.RequestStarted("m1");
        scope.Failed();
        cts.Cancel();
        scope.Dispose();

        Assert.Equal(AiUsageOutcome.Canceled, kit.Single().Outcome);
    }

    [Fact]
    public void Dispose_UnmarkedAndCallerCancelled_IsCanceled()
    {
        var kit = new AiUsageTestKit();
        using var cts = new CancellationTokenSource();
        var scope = kit.Tracker.Begin(AiFeature.CatalogReview, cts.Token);
        scope.RequestStarted("m1");
        cts.Cancel();
        scope.Dispose();

        Assert.Equal(AiUsageOutcome.Canceled, kit.Single().Outcome);
    }

    [Fact]
    public void RecordRequest_CancelledHedgeLoserAfterSuccess_KeepsTheSuccessfulRequestAsLast()
    {
        var kit = new AiUsageTestKit();
        var scope = kit.Tracker.Begin(AiFeature.CatalogReview, CancellationToken.None);
        scope.RequestStarted("m1");
        scope.RequestStarted("m2");
        scope.RecordRequest("m1", 200, AiRequestFailure.None, false);
        scope.RecordRequest("m2", null, AiRequestFailure.Canceled, false);
        scope.Failed(); // the operation failed afterwards (e.g. unusable answer) with no exception
        scope.Dispose();

        var e = kit.Single();
        Assert.Equal(AiUsageErrorCodes.InvalidResponse, e.ErrorCode);
        Assert.Equal("m1", e.Model);
        Assert.True(e.UsedFallbackModel);
    }
}
