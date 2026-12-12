using Helix.Application.Features.AiPractice.Commands.CompleteAiPracticeSession;
using Helix.Application.Features.AiPractice.Common;
using Helix.Application.Features.AiPractice.DTOs;

namespace Helix.UnitTests.Features.AiPractice;

/// <summary>
/// How a finished call's mistakes land in the student's memory: one mistake per topic, counted each time it is made, reopened when a
/// mastered topic comes back (learning-profile plan, slice 2.3).
/// </summary>
public class RecordMistakesTests
{
    private static readonly DateTimeOffset Now = new(2026, 11, 15, 9, 0, 0, TimeSpan.Zero);

    private static GeminiExtractedMistake Grammar(string original, string corrected, string tag = "past-simple",
        string why = "Dùng quá khứ đơn", string? topic = null) =>
        new("Grammar", original, corrected, why, tag, topic);

    private static GeminiExtractedMistake Sound(string phone) =>
        new("Pronunciation", "think, three", $"/{phone}/", "Âm chưa rõ", $"pronunciation:/{phone}/");

    private static List<AiRecordedMistakeItem> Record(LearningMemoryPayload payload, params GeminiExtractedMistake[] report) =>
        CompleteAiPracticeSessionCommandHandler.RecordMistakes(payload, report, sessionId: 7, Now);

    private static AiRecordedMistakeItem Past(string id = "old", string status = "Reviewing") => new()
    {
        Id = id, SessionId = 1, MistakeType = "Grammar", GrammarRuleTag = "past-simple", TopicCode = "grammar.past", MasteryStatus = status,
        OriginalExcerpt = "I see her", CorrectedExcerpt = "I saw her", Explanation = "Dùng quá khứ đơn", OccurrenceCount = 1,
        FirstSeenAt = Now.AddDays(-10), LastSeenAt = Now.AddDays(-3), CreatedAt = Now.AddDays(-3),
        Examples = [new AiMistakeExample("I see her", "I saw her")],
    };

    [Fact]
    public void NewTopic_StartsAMistakeSeenOnce()
    {
        var payload = new LearningMemoryPayload();

        var mistake = Assert.Single(Record(payload, Grammar("I go", "I went")));

        Assert.Same(mistake, Assert.Single(payload.RecordedMistakes));
        Assert.Equal(("grammar.past", "New", 1), (mistake.TopicCode, mistake.MasteryStatus, mistake.OccurrenceCount));
        Assert.Equal((Now, Now), (mistake.FirstSeenAt, mistake.LastSeenAt));
        Assert.Equal(("I go", "I went", 7L), (mistake.OriginalExcerpt, mistake.CorrectedExcerpt, mistake.SessionId));
        Assert.Equal([new AiMistakeExample("I go", "I went")], mistake.Examples);
    }

    [Fact]
    public void SameTopicTwiceInOneReport_IsOneMistakeMadeTwice_ShowingTheFirstExample()
    {
        var payload = new LearningMemoryPayload();

        var mistake = Assert.Single(Record(payload,
            Grammar("I go", "I went"), Grammar("She buyed it", "She bought it", tag: "irregular-past", topic: "grammar.past")));

        Assert.Single(payload.RecordedMistakes);
        Assert.Equal(2, mistake.OccurrenceCount);
        Assert.Equal(("I went", "past-simple"), (mistake.CorrectedExcerpt, mistake.GrammarRuleTag));
        Assert.Equal([new("I go", "I went"), new("She buyed it", "She bought it")], mistake.Examples);
    }

    [Fact]
    public void SameSentenceTwiceInOneReport_CountsOnce()
    {
        var payload = new LearningMemoryPayload();

        var mistake = Assert.Single(Record(payload, Grammar("I go", "I went"), Grammar(" i go ", "I WENT")));

        Assert.Equal(1, mistake.OccurrenceCount);
        Assert.Single(mistake.Examples);
    }

    [Fact]
    public void OpenMistakeOfTheSameTopic_IsCountedAgain_AndKeepsItsEarlierExample()
    {
        var old = Past();
        var payload = new LearningMemoryPayload { RecordedMistakes = [old] };

        var recorded = Record(payload, Grammar("I go", "I went"));

        Assert.Same(old, Assert.Single(recorded));
        Assert.Single(payload.RecordedMistakes);
        Assert.Equal((2, 7L, "I went"), (old.OccurrenceCount, old.SessionId, old.CorrectedExcerpt));
        Assert.Equal((Now.AddDays(-10), Now), (old.FirstSeenAt, old.LastSeenAt));
        Assert.Equal([new("I go", "I went"), new("I see her", "I saw her")], old.Examples);
    }

    [Fact]
    public void MistakeFromBeforeTopics_JoinsTheTopicOfItsRuleTag_AndKeepsItsExample()
    {
        var old = new AiRecordedMistakeItem
        {
            Id = "old", MistakeType = "Grammar", GrammarRuleTag = "past-simple", MasteryStatus = "New",
            OriginalExcerpt = "I see her", CorrectedExcerpt = "I saw her", CreatedAt = Now.AddDays(-5),
        };
        var payload = new LearningMemoryPayload { RecordedMistakes = [old] };

        Record(payload, Grammar("She buyed it", "She bought it", tag: "irregular-past", topic: "grammar.past"));

        Assert.Single(payload.RecordedMistakes);
        Assert.Equal(("grammar.past", 2), (old.TopicCode, old.OccurrenceCount));
        Assert.Equal((Now.AddDays(-5), Now), (old.FirstSeenAt, old.LastSeenAt));
        Assert.Equal([new("She buyed it", "She bought it"), new("I see her", "I saw her")], old.Examples);
    }

    [Fact]
    public void MasteredTopicMadeAgain_IsReopened_NotAddedTwice()
    {
        var mastered = Past(status: "Mastered");
        mastered.ConsecutiveCorrectCount = 2;
        var payload = new LearningMemoryPayload { RecordedMistakes = [mastered] };

        Assert.Same(mastered, Assert.Single(Record(payload, Grammar("I go", "I went"))));

        Assert.Single(payload.RecordedMistakes);
        Assert.Equal(("Reviewing", 0, 1), (mastered.MasteryStatus, mastered.ConsecutiveCorrectCount, mastered.OccurrenceCount));
    }

    // Mastering a mistake closed its earlier times: made again, it counts from one, so a single slip does not bring back months of old
    // times as if they were recent (agreed 2026-12-12). When it was first made stays as it was.
    [Fact]
    public void MasteredTopicMadeAgain_CountsFromOne_AndKeepsWhenItWasFirstMade()
    {
        var mastered = Past(status: "Mastered");
        mastered.OccurrenceCount = 6;
        var firstSeen = mastered.FirstSeenAt;
        var payload = new LearningMemoryPayload { RecordedMistakes = [mastered] };

        Record(payload, Grammar("I go", "I went"));

        Assert.Equal((1, firstSeen, Now), (mastered.OccurrenceCount, mastered.FirstSeenAt, mastered.LastSeenAt));
    }

    [Fact]
    public void OpenMistake_IsPreferredToAMasteredOneOfTheSameTopic()
    {
        var mastered = Past("mastered", "Mastered");
        var open = Past("open");
        var payload = new LearningMemoryPayload { RecordedMistakes = [mastered, open] };

        Assert.Same(open, Assert.Single(Record(payload, Grammar("I go", "I went"))));

        Assert.Equal(("Mastered", 1), (mastered.MasteryStatus, mastered.OccurrenceCount));
    }

    [Fact]
    public void MistakeFiledUnderATopicOfTheOtherSkill_TakesThatSkillsType()
    {
        var payload = new LearningMemoryPayload();

        var mistake = Assert.Single(Record(payload,
            Grammar("do a mistake", "make a mistake", tag: "make-a-mistake", topic: "vocab.collocations")));

        Assert.Equal(("vocab.collocations", "Vocabulary"), (mistake.TopicCode, mistake.MistakeType));
    }

    [Fact]
    public void Examples_KeepTheNewestThree()
    {
        var old = Past();
        old.Examples = [new("a", "A"), new("b", "B"), new("c", "C")];
        var payload = new LearningMemoryPayload { RecordedMistakes = [old] };

        Record(payload, Grammar("I go", "I went"));

        Assert.Equal([new("I go", "I went"), new("a", "A"), new("b", "B")], old.Examples);
    }

    [Fact]
    public void WeakSounds_AreOneMistakePerSound()
    {
        var payload = new LearningMemoryPayload();

        Record(payload, Sound("θ"), Sound("ð"));
        Record(payload, Sound("θ"));

        Assert.Equal([("sound./ð/", 1), ("sound./θ/", 2)],
            payload.RecordedMistakes.Select(m => (m.TopicCode!, m.OccurrenceCount)).OrderBy(m => m.Item1, StringComparer.Ordinal));
    }

    [Fact]
    public void MasteredMistakeLeftAloneFor90Days_IsCleanedOut()
    {
        AiRecordedMistakeItem Mastered(string id, int seenDaysAgo, int? practisedDaysAgo) => new()
        {
            Id = id, MistakeType = "Vocabulary", GrammarRuleTag = id, TopicCode = "vocab.other", MasteryStatus = "Mastered",
            CreatedAt = Now.AddDays(-seenDaysAgo), LastSeenAt = Now.AddDays(-seenDaysAgo),
            LastPracticedAt = practisedDaysAgo is { } days ? Now.AddDays(-days) : null,
        };
        var openButOld = Past("open-but-old");
        openButOld.LastSeenAt = Now.AddDays(-200);
        var payload = new LearningMemoryPayload
        {
            RecordedMistakes = [Mastered("stale", 120, 91), Mastered("practised-lately", 120, 30), Mastered("seen-lately", 60, null), openButOld],
        };

        Record(payload, Grammar("I eat it", "I ate it", tag: "x", topic: "grammar.present"));

        Assert.Equal(["grammar.present", "practised-lately", "seen-lately", "open-but-old"],
            payload.RecordedMistakes.Select(m => m.TopicCode == "grammar.present" ? m.TopicCode : m.Id));
    }

    // ---- when it was made (so "made twice in the last 30 days" is exact, plan 3.6)

    [Fact]
    public void EachTimeItIsMade_IsKept_NewestFirst_TwiceInOneReportCountsTwice()
    {
        var payload = new LearningMemoryPayload();

        var mistake = Assert.Single(Record(payload, Grammar("I go", "I went"), Grammar("I eat", "I ate")));

        Assert.Equal([Now, Now], mistake.SeenAt);
        Assert.Equal(2, mistake.OccurrenceCount);
    }

    [Fact]
    public void MadeAgain_AddsTheNewTime_AndKeepsTheNewestFive()
    {
        var old = Past();
        old.SeenAt = [.. Enumerable.Range(1, 5).Select(day => Now.AddDays(-day))];

        Record(new LearningMemoryPayload { RecordedMistakes = [old] }, Grammar("I go", "I went"));

        Assert.Equal([Now, Now.AddDays(-1), Now.AddDays(-2), Now.AddDays(-3), Now.AddDays(-4)], old.SeenAt);
    }

    // Recorded before its times were kept: the last time it was made is known, so it is kept with the new one.
    [Fact]
    public void MadeAgain_BeforeItsTimesWereKept_KeepsTheLastKnownTimeToo()
    {
        var old = Past();

        Record(new LearningMemoryPayload { RecordedMistakes = [old] }, Grammar("I go", "I went"));

        Assert.Equal([Now, Now.AddDays(-3)], old.SeenAt);
    }

    [Fact]
    public void MasteredMistakeMadeAgain_ForgetsItsEarlierTimes()
    {
        var mastered = Past(status: "Mastered");
        mastered.SeenAt = [Now.AddDays(-3), Now.AddDays(-5)];

        Record(new LearningMemoryPayload { RecordedMistakes = [mastered] }, Grammar("I go", "I went"));

        Assert.Equal([Now], mastered.SeenAt);
    }

    [Fact]
    public void MasteredMistake_LeavesTheWeaknesses()
    {
        var payload = new LearningMemoryPayload();
        var mistake = Assert.Single(Record(payload, Grammar("I go", "I went")));
        Assert.Equal(["past-simple: Dùng quá khứ đơn"], MistakeMastery.ActiveWeaknesses(payload.RecordedMistakes, Now));

        MistakeMastery.Apply(mistake, isCorrect: true, Now);
        var sameDay = MistakeMastery.Apply(mistake, isCorrect: true, Now.AddHours(1));
        var newlyMastered = MistakeMastery.Apply(mistake, isCorrect: true, Now.AddDays(1));

        Assert.False(sameDay); // a second correct result the same day does not count
        Assert.True(newlyMastered);
        Assert.Empty(MistakeMastery.ActiveWeaknesses(payload.RecordedMistakes, Now.AddDays(1)));
    }
}
