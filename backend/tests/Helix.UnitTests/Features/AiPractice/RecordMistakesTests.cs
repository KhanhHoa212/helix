using Helix.Application.Features.AiPractice.Commands.CompleteAiPracticeSession;
using Helix.Application.Features.AiPractice.Common;
using Helix.Application.Features.AiPractice.DTOs;

namespace Helix.UnitTests.Features.AiPractice;

/// <summary>How a finished call's mistakes land in the student's memory, and leave it again once mastered.</summary>
public class RecordMistakesTests
{
    private static readonly DateTimeOffset Now = new(2026, 11, 15, 9, 0, 0, TimeSpan.Zero);

    private static GeminiExtractedMistake Grammar(string original, string corrected, string tag, string why = "Dùng quá khứ đơn") =>
        new("Grammar", original, corrected, why, tag);

    [Fact]
    public void SameRuleTwiceInOneReport_IsRecordedOnce_KeepingTheFirstExample()
    {
        var payload = new LearningMemoryPayload();

        var recorded = CompleteAiPracticeSessionCommandHandler.RecordMistakes(
            payload,
            [Grammar("I go", "I went", "past_simple"), Grammar("I eat", "I ate", "past_simple")],
            sessionId: 7,
            Now);

        var mistake = Assert.Single(recorded);
        Assert.Equal("I went", mistake.CorrectedExcerpt);
        Assert.Single(payload.RecordedMistakes);
    }

    [Fact]
    public void OpenMistakeOfTheSameRule_IsUpdatedNotDuplicated()
    {
        var old = new AiRecordedMistakeItem { Id = "old", SessionId = 1, GrammarRuleTag = "past_simple", CorrectedExcerpt = "I saw" };
        var payload = new LearningMemoryPayload { RecordedMistakes = [old] };

        var recorded = CompleteAiPracticeSessionCommandHandler.RecordMistakes(
            payload, [Grammar("I go", "I went", "past_simple")], sessionId: 7, Now);

        Assert.Same(old, Assert.Single(recorded));
        Assert.Equal(7, old.SessionId);
        Assert.Equal("I went", old.CorrectedExcerpt);
        Assert.Single(payload.RecordedMistakes);
    }

    [Fact]
    public void Weakness_StartsWithItsRule_AndReplacesOlderLinesOfThatRule()
    {
        var payload = new LearningMemoryPayload { ActiveWeaknesses = ["past_simple: old note", "articles: a/an"] };

        CompleteAiPracticeSessionCommandHandler.RecordMistakes(
            payload, [Grammar("I go", "I went", "past_simple", "Dùng quá khứ đơn")], sessionId: 7, Now);

        Assert.Equal(["past_simple: Dùng quá khứ đơn", "articles: a/an"], payload.ActiveWeaknesses);
    }

    [Fact]
    public void MasteredMistake_RemovesItsWeakness()
    {
        var payload = new LearningMemoryPayload();
        var mistake = Assert.Single(CompleteAiPracticeSessionCommandHandler.RecordMistakes(
            payload, [Grammar("I go", "I went", "past_simple")], sessionId: 7, Now));
        Assert.Single(payload.ActiveWeaknesses);

        MistakeMastery.Apply(mistake, isCorrect: true, Now);
        var sameDay = MistakeMastery.Apply(mistake, isCorrect: true, Now.AddHours(1));
        var newlyMastered = MistakeMastery.Apply(mistake, isCorrect: true, Now.AddDays(1));
        MistakeMastery.ForgetWeaknesses(payload.ActiveWeaknesses, [mistake.GrammarRuleTag]);

        Assert.False(sameDay); // a second correct result the same day does not count
        Assert.True(newlyMastered);
        Assert.Empty(payload.ActiveWeaknesses);
    }

    [Fact]
    public void Weaknesses_AreCapped()
    {
        var payload = new LearningMemoryPayload
        {
            ActiveWeaknesses = Enumerable.Range(1, 20).Select(i => $"rule_{i}: note").ToList()
        };

        CompleteAiPracticeSessionCommandHandler.RecordMistakes(
            payload, [Grammar("I go", "I went", "past_simple")], sessionId: 7, Now);

        Assert.Equal(MistakeMastery.MaxActiveWeaknesses, payload.ActiveWeaknesses.Count);
        Assert.StartsWith("past_simple:", payload.ActiveWeaknesses[0]);
    }
}
