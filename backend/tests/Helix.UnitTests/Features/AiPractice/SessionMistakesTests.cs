using Helix.Application.Features.AiPractice.Common;
using Helix.Application.Features.AiPractice.DTOs;

namespace Helix.UnitTests.Features.AiPractice;

/// <summary>
/// A call's own mistakes, as its report and "Fix it" show them: one per sentence the call report found, read from the call's stored
/// report, even when the memory files several of them under one topic, each pointing to the memory mistake its practice goes to.
/// </summary>
public class SessionMistakesTests
{
    private const long SessionId = 7;
    private static readonly DateTimeOffset At = new(2026, 12, 12, 9, 0, 0, TimeSpan.Zero);

    private static GeminiExtractedMistake Found(string original, string corrected, string tag = "subject-verb-agreement",
        string? topic = "grammar.present", string type = "Grammar") =>
        new(type, original, corrected, "Chia động từ theo chủ ngữ", tag, topic);

    private static AiRecordedMistakeItem Filed(string id, string topic, string status = "Reviewing", int daysAgo = 0) => new()
    {
        Id = id, TopicCode = topic, MistakeType = "Grammar", GrammarRuleTag = "tag", MasteryStatus = status, PracticeCount = 2,
        LastSeenAt = At.AddDays(-daysAgo), CreatedAt = At.AddDays(-daysAgo),
    };

    [Fact]
    public void Of_TwoSentencesOfOneTopic_AreTwoItems_ThatPractiseTheTopicsMistake()
    {
        var items = SessionMistakes.Of(SessionId,
            [Found("He go to school", "He goes to school"), Found("She don't like it", "She doesn't like it")],
            [Filed("present", "grammar.present")], At);

        Assert.Equal(["He goes to school", "She doesn't like it"], items.Select(i => i.CorrectedExcerpt));
        Assert.Equal(["present~7~0", "present~7~1"], items.Select(i => i.Id));
        Assert.All(items, i => Assert.Equal(("Reviewing", 2, "grammar.present", SessionId), (i.MasteryStatus, i.PracticeCount, i.TopicCode, i.SessionId)));
    }

    [Fact]
    public void Of_TheSameSentenceTwice_IsOneItem() =>
        Assert.Single(SessionMistakes.Of(SessionId, [Found("He go", "He goes"), Found("he go", "he goes")], [Filed("present", "grammar.present")], At));

    [Fact]
    public void Of_TakesTheOpenMistakeOfTheTopic_OverAMasteredOne()
    {
        var items = SessionMistakes.Of(SessionId, [Found("He go", "He goes")],
            [Filed("closed", "grammar.present", "Mastered"), Filed("open", "grammar.present", "New", daysAgo: 5)], At);

        Assert.Equal(("open~7~0", "New"), (Assert.Single(items).Id, items[0].MasteryStatus));
    }

    // A memory written before one mistake per topic can hold several of one topic: each sentence takes its own, mastered or not, not
    // another open one of the topic (found trying the app on 2026-12-12).
    [Fact]
    public void Of_ASentenceWithItsOwnMistakeInMemory_TakesThatOne_EvenWhenMastered()
    {
        var own = Filed("own", "grammar.present", "Mastered");
        own.OriginalExcerpt = "She don't like it";
        own.CorrectedExcerpt = "She doesn't like it";
        var otherOpen = Filed("other", "grammar.present", "New", daysAgo: 1);
        otherOpen.OriginalExcerpt = "It rain";
        otherOpen.CorrectedExcerpt = "It rains";
        var asExample = Filed("example", "grammar.present", "Reviewing", daysAgo: 2);
        asExample.Examples = [new AiMistakeExample("He go to school", "He goes to school")];

        var items = SessionMistakes.Of(SessionId,
            [Found("She don't like it", "She doesn't like it"), Found("He go to school", "He goes to school"), Found("I has", "I have")],
            [own, otherOpen, asExample], At);

        Assert.Equal(["own~7~0", "example~7~1", "other~7~2"], items.Select(i => i.Id));
        Assert.Equal("Mastered", items[0].MasteryStatus);
    }

    // Pushed out of the memory since the call: still shown, with nothing for a drill to practise.
    [Fact]
    public void Of_ATopicNoLongerInMemory_IsListedForReadingOnly()
    {
        var item = Assert.Single(SessionMistakes.Of(SessionId, [Found("He go", "He goes")], [], At));

        Assert.Equal(("New", "~7~0"), (item.MasteryStatus, item.Id));
        Assert.Null(SessionMistakes.Parse(item.Id));
    }

    // A report written before topics has no topic code: its rule tag finds the topic, as it does for the memory.
    [Fact]
    public void Of_AReportFromBeforeTopics_FindsTheTopicByItsRuleTag() =>
        Assert.Equal("past~7~0", Assert.Single(SessionMistakes.Of(SessionId,
            [Found("I go", "I went", tag: "past-simple", topic: null)], [Filed("past", "grammar.past")], At)).Id);

    [Fact]
    public void Of_AWeakSound_IsAPronunciationItemOfItsSound()
    {
        var sound = new AiRecordedMistakeItem
        {
            Id = "th", TopicCode = "sound./θ/", MistakeType = "Pronunciation", GrammarRuleTag = "pronunciation:/θ/", CreatedAt = At,
        };

        var item = Assert.Single(SessionMistakes.Of(SessionId,
            [Found("think", "/θ/ trong: think", "pronunciation:/θ/", topic: null, type: "Pronunciation")], [sound], At));

        Assert.True(MistakeMastery.IsSound(item));
        Assert.Equal(("th~7~0", "pronunciation:/θ/"), (item.Id, item.GrammarRuleTag));
    }

    [Fact]
    public void Of_NoReportedMistakes_IsEmpty() => Assert.Empty(SessionMistakes.Of(SessionId, null, [Filed("present", "grammar.present")], At));

    [Fact]
    public void Parse_ReadsTheMemoryMistakeTheCallAndTheLineOfAnItem() =>
        Assert.Equal(("present", 7L, 1), SessionMistakes.Parse("present~7~1"));

    [Theory]
    [InlineData("m-grammar")]
    [InlineData("~7~0")]
    [InlineData("present~seven~0")]
    [InlineData("present~7")]
    [InlineData("present~7~-1")]
    [InlineData(null)]
    public void Parse_AnyOtherId_IsNoItem(string? id) => Assert.Null(SessionMistakes.Parse(id));
}
