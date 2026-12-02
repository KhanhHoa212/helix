using Helix.Application.Features.SelfStudy;
using Helix.Application.Features.SelfStudy.Commands;

namespace Helix.UnitTests.Features.SelfStudy;

/// <summary>
/// The approved bank kept for a minute: read once within the minute, read again after it, and never the way to serve a question that
/// was retired meanwhile.
/// </summary>
public class SelfStudyBankCacheTests
{
    private sealed class Clock(DateTimeOffset start) : TimeProvider
    {
        public DateTimeOffset Now { get; set; } = start;
        public override DateTimeOffset GetUtcNow() => Now;
    }

    [Fact]
    public async Task Questions_WithinTheMinute_AreReadOnce_AndAfterItAgain()
    {
        var f = new SelfStudyFixture();
        f.AddQuestion(1);
        var clock = new Clock(SelfStudyFixture.Now);
        var cache = new SelfStudyBankCache(clock);

        var first = await cache.QuestionsAsync(f.Context.Object, [1], CancellationToken.None);
        f.AddQuestion(2); // approved meanwhile
        var cached = await cache.QuestionsAsync(f.Context.Object, [1], CancellationToken.None);
        clock.Now += SelfStudyBankCache.Lifetime + TimeSpan.FromSeconds(1);
        var fresh = await cache.QuestionsAsync(f.Context.Object, [1], CancellationToken.None);

        Assert.Equal([1L], first.Select(q => q.VersionId));
        Assert.Equal([1L], cached.Select(q => q.VersionId));
        Assert.Equal([1L, 2L], fresh.Select(q => q.VersionId).Order());
    }

    [Fact]
    public async Task Questions_EachCallerGetsItsOwnList()
    {
        var f = new SelfStudyFixture();
        f.AddQuestion(1);
        var cache = new SelfStudyBankCache(new Clock(SelfStudyFixture.Now));

        var first = await cache.QuestionsAsync(f.Context.Object, [1], CancellationToken.None);
        first.Add(new BankQuestion(99, 99, "A1", null, null, IsDraft: true)); // as the start command adds drafts
        var second = await cache.QuestionsAsync(f.Context.Object, [1], CancellationToken.None);

        Assert.Equal([1L], second.Select(q => q.VersionId));
    }

    [Fact]
    public async Task Start_AQuestionRetiredWhileCached_IsNeverServed()
    {
        var f = new SelfStudyFixture();
        for (var id = 1; id <= 5; id++) f.AddQuestion(id);
        f.ExposeSetItems();
        var cache = new SelfStudyBankCache(new Clock(SelfStudyFixture.Now));
        await cache.QuestionsAsync(f.Context.Object, [1], CancellationToken.None); // the bank is now cached with all five

        f.Versions.Single(v => v.Id == 3).ReviewStatus = "Retired";
        var session = await f.StartWith(cache).Handle(new StartSelfStudySessionCommand("Grammar"), CancellationToken.None);

        Assert.Equal(4, session.Items.Count);
        Assert.DoesNotContain(session.Items, i => i.Prompt == "Question 3?");
    }

    [Fact]
    public async Task StillUsable_LeavesOutRetiredAndUnknownQuestions()
    {
        var f = new SelfStudyFixture();
        f.AddQuestion(1);
        f.AddQuestion(2);
        f.ExposeSetItems();
        f.Sets.Single(s => s.Id == 2).DeletedAt = SelfStudyFixture.Now;

        var usable = await SelfStudyBank.StillUsableAsync(f.Context.Object, [1, 2, 77], CancellationToken.None);

        Assert.Equal([1L], usable);
    }
}
