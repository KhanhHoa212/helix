using System.Text.Json;
using Helix.Application.Features.AiPractice.Common;
using Helix.Application.Features.AiPractice.DTOs;

namespace Helix.UnitTests.Features.AiPractice;

/// <summary>
/// The "recurring mistakes" lines the speaking partner and the summaries read: worked out from the open mistakes each time, no longer a
/// stored list (learning-profile plan, slice 2.3).
/// </summary>
public class ActiveWeaknessesTests
{
    private static readonly DateTimeOffset Now = new(2026, 11, 15, 9, 0, 0, TimeSpan.Zero);

    private static AiRecordedMistakeItem Mistake(string tag, int times, int seenDaysAgo, string status = "Reviewing") => new()
    {
        Id = tag, GrammarRuleTag = tag, Explanation = "note", MasteryStatus = status, OccurrenceCount = times,
        LastSeenAt = Now.AddDays(-seenDaysAgo), CreatedAt = Now.AddDays(-seenDaysAgo),
    };

    // Priority = times made × 0.5^(days since last made / 21).
    [Fact]
    public void ActiveWeaknesses_AreTheOpenMistakes_MostOftenAndLatestMadeFirst()
    {
        var lines = MistakeMastery.ActiveWeaknesses(
        [
            Mistake("once-today", 1, 0),
            Mistake("four-times-three-weeks-ago", 4, 21),
            Mistake("three-times-today", 3, 0),
            Mistake("mastered", 10, 0, "Mastered"),
        ], Now);

        Assert.Equal(["three-times-today: note", "four-times-three-weeks-ago: note", "once-today: note"], lines);
    }

    [Fact]
    public void ActiveWeaknesses_KeepTheTwelveFirst()
    {
        var lines = MistakeMastery.ActiveWeaknesses(Enumerable.Range(1, 20).Select(n => Mistake($"rule-{n}", n, 0)).ToList(), Now);

        Assert.Equal(MistakeMastery.MaxActiveWeaknesses, lines.Count);
        Assert.Equal(("rule-20: note", "rule-9: note"), (lines[0], lines[^1]));
    }

    [Fact]
    public void ActiveWeaknesses_CountAMistakeFromBeforeTopicsOnce_FromTheDateItWasRecorded()
    {
        // "old" has no count and no last-seen date (written before topics); a null entry is skipped.
        var memory = AiPracticeJson.Memory("""
            {"RecordedMistakes":[
              null,
              {"Id":"old","GrammarRuleTag":"old","Explanation":"note","MasteryStatus":"New","CreatedAt":"2026-10-25T09:00:00+00:00"},
              {"Id":"twice","GrammarRuleTag":"twice","Explanation":"note","MasteryStatus":"New","OccurrenceCount":2,
               "LastSeenAt":"2026-09-16T09:00:00+00:00","CreatedAt":"2026-11-15T09:00:00+00:00"},
              {"Id":"once","GrammarRuleTag":"once","Explanation":"note","MasteryStatus":"New","OccurrenceCount":1,
               "LastSeenAt":"2026-10-24T09:00:00+00:00","CreatedAt":"2026-10-24T09:00:00+00:00"}
            ]}
            """);

        // old: 1 × 0.5^(21/21) = 0.5; once: 1 × 0.5^(22/21) ≈ 0.48; twice: 2 × 0.5^(60/21) ≈ 0.28 (its last-seen date, not CreatedAt).
        Assert.Equal(["old: note", "once: note", "twice: note"], MistakeMastery.ActiveWeaknesses(memory.RecordedMistakes, Now));
    }

    // The app on main shares the database and, until it runs this code, still reads a stored "ActiveWeaknesses" list: every save writes
    // the open mistakes' lines there, in the same order.
    [Fact]
    public void LearningMemoryPayload_Saved_WritesTheOpenMistakesLinesForTheOlderVersion()
    {
        var payload = new LearningMemoryPayload
        {
            RecordedMistakes =
            [
                Mistake("once-today", 1, 0),
                Mistake("four-times-three-weeks-ago", 4, 21),
                Mistake("mastered", 10, 0, "Mastered"),
            ],
        };

        using var json = JsonDocument.Parse(JsonSerializer.Serialize(payload));

        Assert.Equal(["four-times-three-weeks-ago: note", "once-today: note"],
            json.RootElement.GetProperty("ActiveWeaknesses").EnumerateArray().Select(e => e.GetString()));
    }

    // A list the older version stored (free text from its turns) is never read back, and the next save replaces it.
    [Fact]
    public void LearningMemoryPayload_ListStoredByTheOlderVersion_IsNotReadBack()
    {
        var memory = AiPracticeJson.Memory("""{"ActiveWeaknesses":["free text from a turn"],"RecordedMistakes":[]}""");

        Assert.Empty(memory.ActiveWeaknessesForOlderVersion);
        Assert.DoesNotContain("free text from a turn", JsonSerializer.Serialize(memory));
    }
}
