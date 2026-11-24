using Helix.Application.Features.AiPractice.DTOs;
using Helix.Application.Features.AiPractice.Queries.GetStudentAiContext;
using Helix.Infrastructure.Services;
using MediatR;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Moq;

namespace Helix.UnitTests.Features.AiPractice;

public class StudentAiContextCacheTests
{
    private static readonly StudentAiContextSummaryDto Context = new(
        EffectiveCefrLevel: "A2",
        EffectiveCourseLevel: "Elementary",
        LearningGoals: ["Travel English"],
        DeviceAvailability: ["Mobile"],
        StrongestSkill: null,
        WeakestSkill: null,
        ActiveWeaknesses: [],
        LastMentorFeedback: null);

    private static StudentAiContextCache CreateCache(Mock<ISender> sender)
    {
        var services = new ServiceCollection();
        services.AddScoped(_ => sender.Object);
        var provider = services.BuildServiceProvider();
        return new StudentAiContextCache(
            new MemoryCache(new MemoryCacheOptions()),
            provider.GetRequiredService<IServiceScopeFactory>(),
            NullLogger<StudentAiContextCache>.Instance);
    }

    [Fact]
    public async Task Prefetch_ThenTurns_LoadTheContextOnceForTheCall()
    {
        var sender = new Mock<ISender>();
        sender.Setup(s => s.Send(It.IsAny<GetStudentAiContextQuery>(), It.IsAny<CancellationToken>())).ReturnsAsync(Context);
        var cache = CreateCache(sender);

        cache.Prefetch(10, 1);
        var first = await cache.GetAsync(10, 1, CancellationToken.None);
        var second = await cache.GetAsync(10, 1, CancellationToken.None);

        Assert.Same(Context, first);
        Assert.Same(Context, second);
        sender.Verify(s => s.Send(It.IsAny<GetStudentAiContextQuery>(), It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task TurnArrivingWhilePrefetchRuns_WaitsOnThatLoadInsteadOfStartingAnother()
    {
        var release = new TaskCompletionSource<StudentAiContextSummaryDto>(TaskCreationOptions.RunContinuationsAsynchronously);
        var sender = new Mock<ISender>();
        sender.Setup(s => s.Send(It.IsAny<GetStudentAiContextQuery>(), It.IsAny<CancellationToken>())).Returns(release.Task);
        var cache = CreateCache(sender);

        cache.Prefetch(10, 1);
        var turn = cache.GetAsync(10, 1, CancellationToken.None);
        Assert.False(turn.IsCompleted);

        release.SetResult(Context);
        Assert.Same(Context, await turn);
        sender.Verify(s => s.Send(It.IsAny<GetStudentAiContextQuery>(), It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Load_IsForTheGivenStudent_NotTheSignedInUser()
    {
        // The prefetch runs outside the student's request, so the student is passed explicitly.
        var sender = new Mock<ISender>();
        sender.Setup(s => s.Send(It.IsAny<GetStudentAiContextQuery>(), It.IsAny<CancellationToken>())).ReturnsAsync(Context);
        var cache = CreateCache(sender);

        await cache.GetAsync(42, 7, CancellationToken.None);

        sender.Verify(s => s.Send(It.Is<GetStudentAiContextQuery>(q => q.StudentId == 42), It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task FailedPrefetch_IsRetriedByTheTurn()
    {
        // The first load is held open so the turn deterministically joins it before it fails
        // (otherwise a fast failure would let the turn start its own, successful, retry).
        var firstLoad = new TaskCompletionSource<StudentAiContextSummaryDto>(TaskCreationOptions.RunContinuationsAsynchronously);
        var calls = 0;
        var sender = new Mock<ISender>();
        sender.Setup(s => s.Send(It.IsAny<GetStudentAiContextQuery>(), It.IsAny<CancellationToken>()))
            .Returns(() => Interlocked.Increment(ref calls) == 1
                ? firstLoad.Task
                : Task.FromResult(Context));
        var cache = CreateCache(sender);

        cache.Prefetch(10, 1);
        var turn = cache.GetAsync(10, 1, CancellationToken.None);
        firstLoad.SetException(new TimeoutException("database busy"));
        await Assert.ThrowsAsync<TimeoutException>(() => turn);

        Assert.Same(Context, await cache.GetAsync(10, 1, CancellationToken.None));
        Assert.Equal(2, calls);
    }

    [Fact]
    public async Task EachCall_HasItsOwnContext()
    {
        var sender = new Mock<ISender>();
        sender.Setup(s => s.Send(It.IsAny<GetStudentAiContextQuery>(), It.IsAny<CancellationToken>())).ReturnsAsync(Context);
        var cache = CreateCache(sender);

        await cache.GetAsync(10, 1, CancellationToken.None);
        await cache.GetAsync(10, 2, CancellationToken.None);

        sender.Verify(s => s.Send(It.IsAny<GetStudentAiContextQuery>(), It.IsAny<CancellationToken>()), Times.Exactly(2));
    }

    [Fact]
    public async Task TurnGivingUp_DoesNotCancelTheSharedLoad()
    {
        var release = new TaskCompletionSource<StudentAiContextSummaryDto>(TaskCreationOptions.RunContinuationsAsynchronously);
        var sender = new Mock<ISender>();
        sender.Setup(s => s.Send(It.IsAny<GetStudentAiContextQuery>(), It.IsAny<CancellationToken>())).Returns(release.Task);
        var cache = CreateCache(sender);

        using var cancelled = new CancellationTokenSource();
        var giveUp = cache.GetAsync(10, 1, cancelled.Token);
        cancelled.Cancel();
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => giveUp);

        release.SetResult(Context);
        Assert.Same(Context, await cache.GetAsync(10, 1, CancellationToken.None));
        sender.Verify(s => s.Send(It.IsAny<GetStudentAiContextQuery>(), It.IsAny<CancellationToken>()), Times.Once);
    }
}
