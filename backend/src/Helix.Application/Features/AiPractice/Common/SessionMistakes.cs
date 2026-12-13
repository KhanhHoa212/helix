using System.Globalization;
using Helix.Application.Features.AiPractice.DTOs;
using Helix.Application.Features.LearningCompanion;

namespace Helix.Application.Features.AiPractice.Common;

/// <summary>
/// The mistakes of one call, as its report, its "Fix it" drill and its review show them: every mistake the call report found, one per
/// sentence, read from the call's own stored report, which never changes once the call has ended. The student's memory keeps one mistake
/// per topic (<see cref="MistakeTopic"/>) under the latest call that made it, so read from there, two sentences of one topic would show as
/// one, and a later call of the same topic would take an earlier call's mistakes away.
/// <para>
/// Each item takes the practice state of its topic's memory mistake (the one a drill or a review updates) and has an id of its own,
/// <c>{memory mistake id}~{call id}~{line of the report}</c>, which <see cref="Parse"/> reads back. An item whose topic is no longer in the
/// memory (cleaned out, or pushed out by newer mistakes) is for reading only: its id names no memory mistake.
/// </para>
/// </summary>
public static class SessionMistakes
{
    private const char Separator = '~';

    /// <summary>The call's mistakes, in the report's order. <paramref name="at"/> is when the call ended.</summary>
    public static List<AiRecordedMistakeItem> Of(
        long sessionId,
        IReadOnlyList<GeminiExtractedMistake?>? found,
        IEnumerable<AiRecordedMistakeItem?> memory,
        DateTimeOffset at)
    {
        var items = new List<AiRecordedMistakeItem>();
        if (found is null) return items;
        var mistakes = memory.OfType<AiRecordedMistakeItem>().ToList();

        for (var line = 0; line < found.Count; line++)
        {
            if (found[line] is not { } mistake) continue;
            // The same cuts as the memory (CompleteAiPracticeSessionCommandHandler.RecordMistakes), so a sentence reads the same in both.
            var original = StudentAiMemoryHelper.Truncate(mistake.OriginalExcerpt, 250);
            var corrected = StudentAiMemoryHelper.Truncate(mistake.CorrectedExcerpt, 250);
            if (items.Any(i => Same(i.OriginalExcerpt, original) && Same(i.CorrectedExcerpt, corrected))) continue;

            var topic = MistakeTopic.Of(mistake.MistakeType, mistake.TopicCode, mistake.GrammarRuleTag);
            var filed = FiledUnder(mistakes, topic, original, corrected);
            items.Add(new AiRecordedMistakeItem
            {
                Id = string.Join(Separator, filed?.Id ?? string.Empty, sessionId.ToString(CultureInfo.InvariantCulture),
                    line.ToString(CultureInfo.InvariantCulture)),
                SessionId = sessionId,
                TopicCode = topic,
                MistakeType = LearningTopics.Find(topic)?.Skill ?? CompanionSkills.Grammar,
                OriginalExcerpt = original,
                CorrectedExcerpt = corrected,
                Explanation = StudentAiMemoryHelper.Truncate(mistake.Explanation, 300),
                GrammarRuleTag = StudentAiMemoryHelper.Truncate(mistake.GrammarRuleTag, 60),
                MasteryStatus = filed?.MasteryStatus ?? "New",
                PracticeCount = filed?.PracticeCount ?? 0,
                CorrectCount = filed?.CorrectCount ?? 0,
                ConsecutiveCorrectCount = filed?.ConsecutiveCorrectCount ?? 0,
                LastPracticedAt = filed?.LastPracticedAt,
                LastCorrectAt = filed?.LastCorrectAt,
                CreatedAt = at,
            });
        }

        return items;
    }

    /// <summary>
    /// What an item's id names: the memory mistake its practice goes to, the call, and the line of that call's report. Null for any other
    /// id, a memory mistake's own id included (a screen opened before items had ids of their own still sends those).
    /// </summary>
    public static (string MistakeId, long SessionId, int Line)? Parse(string? id)
    {
        var parts = id?.Split(Separator);
        return parts is { Length: 3 } && parts[0].Length > 0
               && long.TryParse(parts[1], NumberStyles.None, CultureInfo.InvariantCulture, out var session)
               && int.TryParse(parts[2], NumberStyles.None, CultureInfo.InvariantCulture, out var line)
            ? (parts[0], session, line)
            : null;
    }

    /// <summary>
    /// The memory mistake of the sentence: the one of its topic that holds the sentence (as its excerpt or one of its examples), mastered
    /// or not, since a memory written before one mistake per topic can hold several of a topic. Else the topic's open one, else its latest,
    /// which is the one the call report reopens (the same choice as <c>RecordMistakes</c>).
    /// </summary>
    private static AiRecordedMistakeItem? FiledUnder(IEnumerable<AiRecordedMistakeItem> mistakes, string topic, string original, string corrected) =>
        mistakes.Where(m => MistakeTopic.Of(m) == topic)
            .OrderByDescending(m => Holds(m, original, corrected))
            .ThenBy(MistakeMastery.IsMastered)
            .ThenByDescending(MistakeMastery.LastSeen)
            .FirstOrDefault();

    private static bool Holds(AiRecordedMistakeItem mistake, string original, string corrected) =>
        (Same(mistake.OriginalExcerpt, original) && Same(mistake.CorrectedExcerpt, corrected))
        || (mistake.Examples ?? []).Any(e => e is not null && Same(e.Original, original) && Same(e.Corrected, corrected));

    private static bool Same(string? a, string? b) => string.Equals(a?.Trim(), b?.Trim(), StringComparison.OrdinalIgnoreCase);
}
