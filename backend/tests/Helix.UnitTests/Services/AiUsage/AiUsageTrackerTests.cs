using Helix.Domain.Enums;
using Helix.Infrastructure.Services.AiUsage;

namespace Helix.UnitTests.Services.AiUsage;

public class AiUsageTrackerTests
{
    [Fact]
    public async Task TrackAsync_OperationReturns_MarksSucceeded()
    {
        var kit = new AiUsageTestKit();

        var result = await kit.Tracker.TrackAsync(AiFeature.CatalogReview, CancellationToken.None, () =>
        {
            AiUsageScope.Current!.RequestStarted("m1");
            AiUsageScope.Current!.RecordRequest("m1", 200, AiRequestFailure.None, false);
            return Task.FromResult(7);
        });

        Assert.Equal(7, result);
        var e = kit.Single();
        Assert.Equal(AiUsageOutcome.Succeeded, e.Outcome);
        Assert.Equal(AiFeature.CatalogReview, e.Feature);
        Assert.Null(AiUsageScope.Current);
    }

    [Fact]
    public async Task TrackAsync_IsFailureTrue_MarksFailedWithErrorCode()
    {
        var kit = new AiUsageTestKit();

        await kit.Tracker.TrackAsync(AiFeature.CatalogGeneration, CancellationToken.None,
            () => Task.FromResult("CATALOG_AI_RATE_LIMITED"),
            isFailure: code => code.Length > 0, errorCode: code => code);

        var e = kit.Single();
        Assert.Equal(AiUsageOutcome.Failed, e.Outcome);
        Assert.Equal("AI_RATE_LIMITED", e.ErrorCode);
    }

    [Fact]
    public async Task TrackAsync_OperationThrows_MarksFailedAndRethrowsSameException()
    {
        var kit = new AiUsageTestKit();
        var boom = new HttpRequestException("boom");

        var thrown = await Assert.ThrowsAsync<HttpRequestException>(() =>
            kit.Tracker.TrackAsync<int>(AiFeature.CatalogReview, CancellationToken.None, () => throw boom));

        Assert.Same(boom, thrown);
        var e = kit.Single();
        Assert.Equal(AiUsageOutcome.Failed, e.Outcome);
        Assert.Equal("AI_UNAVAILABLE", e.ErrorCode);
    }

    [Fact]
    public void Begin_NoHttpUser_UserIdNull()
    {
        var kit = new AiUsageTestKit(userId: null);
        kit.Tracker.Begin(AiFeature.SubmissionFeedback, CancellationToken.None).Dispose();

        Assert.Null(kit.Single().UserId);
    }

    [Fact]
    public void Begin_SignedInUser_UserIdParsed()
    {
        var kit = new AiUsageTestKit(userId: "42");
        kit.Tracker.Begin(AiFeature.SubmissionFeedback, CancellationToken.None).Dispose();

        Assert.Equal(42, kit.Single().UserId);
    }

    [Fact]
    public void Begin_NonNumericUserId_UserIdNull()
    {
        var kit = new AiUsageTestKit(userId: "abc");
        kit.Tracker.Begin(AiFeature.SubmissionFeedback, CancellationToken.None).Dispose();

        Assert.Null(kit.Single().UserId);
    }

    [Fact]
    public void NullTracker_EnqueuesNothing()
    {
        var kit = new AiUsageTestKit();
        var scope = NullAiUsageTracker.Instance.Begin(AiFeature.CatalogReview, CancellationToken.None);
        scope.RequestStarted("m1");
        scope.Succeeded();
        scope.Dispose();

        Assert.Empty(kit.Drain());
        Assert.Null(AiUsageScope.Current);
    }

    [Fact]
    public void Begin_SameFeatureAlreadyOpen_JoinsAndTheOuterScopeEnqueuesOneEvent()
    {
        var kit = new AiUsageTestKit();
        var outer = kit.Tracker.Begin(AiFeature.AcademicAssistant, CancellationToken.None);
        var inner = kit.Tracker.Begin(AiFeature.AcademicAssistant, CancellationToken.None);

        Assert.Same(outer, AiUsageScope.Current); // the joined scope does not replace Current
        AiUsageScope.Current!.RequestStarted("m1");
        AiUsageScope.Current!.RecordRequest("m1", 200, AiRequestFailure.None, false);
        AiUsageScope.Current!.AddTokens(10, 5, 1);
        inner.Failed("AI_TIMEOUT"); // an inner failure that the turn rescued must not leak into the event
        inner.Dispose();
        Assert.Empty(kit.Drain());
        Assert.Same(outer, AiUsageScope.Current);

        outer.Succeeded();
        outer.Dispose();

        var e = kit.Single();
        Assert.Equal(AiUsageOutcome.Succeeded, e.Outcome);
        Assert.Equal(1, e.Requests);
        Assert.Equal(10, e.InputTokens);
        Assert.Null(AiUsageScope.Current);
    }

    [Fact]
    public void Begin_DifferentFeatureOpen_GetsItsOwnEvent()
    {
        var kit = new AiUsageTestKit();
        var outer = kit.Tracker.Begin(AiFeature.AcademicAssistant, CancellationToken.None);
        var inner = kit.Tracker.Begin(AiFeature.CatalogReview, CancellationToken.None);
        inner.RequestStarted("m1");
        inner.Succeeded();
        inner.Dispose();
        outer.RequestStarted("m1");
        outer.Succeeded();
        outer.Dispose();

        var events = kit.Drain();
        Assert.Equal(2, events.Count);
        Assert.Contains(events, e => e.Feature == AiFeature.CatalogReview);
        Assert.Contains(events, e => e.Feature == AiFeature.AcademicAssistant);
    }

    [Fact]
    public void OperationTracker_Begin_ReturnsAnOperationThatEnqueuesOneEvent()
    {
        var kit = new AiUsageTestKit();
        Helix.Application.Contracts.Services.IAiOperationTracker tracker = kit.Tracker;

        using (var operation = tracker.Begin(AiFeature.AcademicAssistant, CancellationToken.None))
        {
            AiUsageScope.Current!.RequestStarted("m1");
            operation.Succeeded();
        }

        Assert.Equal(AiFeature.AcademicAssistant, kit.Single().Feature);
    }
}
