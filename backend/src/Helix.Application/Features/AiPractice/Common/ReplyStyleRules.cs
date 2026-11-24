using System.Text.RegularExpressions;

namespace Helix.Application.Features.AiPractice.Common;

/// <summary>
/// Per-turn style instructions for the roleplay partner, worked out from the call so far.
/// A general "do not always ask" line barely changes the model (measured 92-95% of replies still
/// ending with a question); a concrete instruction for THIS reply, based on what the partner actually
/// did in its last replies, does. Measured on the fixed-script dialogue eval: 97.4% of replies ended
/// with a question and the partner asked up to 5 in a row ("interview mode"), and a quarter of the
/// replies opened with the same "That sounds ...".
/// </summary>
public static partial class ReplyStyleRules
{
    /// <summary>Replies in a row that may end with a question before the next one should not (beginners need more prompts).</summary>
    internal const int QuestionsInARowGuided = 2;
    internal const int QuestionsInARow = 1;

    /// <summary>How many recent replies are checked for a repeated opening.</summary>
    internal const int OpeningsChecked = 3;

    /// <summary>Most recent questions of the partner listed so it does not ask them again.</summary>
    internal const int AskedQuestionsListed = 6;

    [GeneratedRegex(@"[A-Za-z']+")]
    private static partial Regex Word();

    [GeneratedRegex(@"[^.!?]*\?")]
    private static partial Regex Question();

    /// <summary>The TURN STYLE part of the turn message, or null when this reply needs no special style.</summary>
    public static string? Build(IReadOnlyList<(string Role, string Content)> recentTurns, bool isGuided)
    {
        var replies = recentTurns
            .Where(t => string.Equals(t.Role, "assistant", StringComparison.OrdinalIgnoreCase) && !string.IsNullOrWhiteSpace(t.Content))
            .Select(t => t.Content.Trim())
            .ToList();
        if (replies.Count == 0)
            return null;

        var lines = new List<string>();

        var questionsInARow = 0;
        for (var i = replies.Count - 1; i >= 0 && replies[i].EndsWith('?'); i--)
            questionsInARow++;
        if (questionsInARow >= (isGuided ? QuestionsInARowGuided : QuestionsInARow))
        {
            lines.Add(
                $"- Your last {(questionsInARow == 1 ? "reply" : $"{questionsInARow} replies")} ended with a question. A real conversation is not an interview: " +
                "if the student answered with a real sentence (about 4 words or more), do NOT end this reply with a question. " +
                "React to what they said, then add one short thing about yourself (an opinion, a small experience, or a fact from 'About you') " +
                "that they can easily reply to, so the conversation keeps going without a question. " +
                "Never fill this space with something the student is supposed to ask for or do (a price, a time, a place, the next step).");
            lines.Add(
                "- A question is still right if their answer was very short (1-3 words), unclear, off-topic or not in English, " +
                "if a goal of the CALL PLAN opens now, or if your role needs that information to do its job (a drink size, a seat, a symptom).");
        }

        var openings = replies
            .TakeLast(OpeningsChecked)
            .Select(Opening)
            .Where(o => o is not null)
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .ToList();
        if (openings.Count > 0)
        {
            lines.Add(
                $"- Your recent replies started with: {string.Join(", ", openings.Select(o => $"\"{o}\""))}. " +
                "Start this reply with different words, and do not use \"That sounds\" again if it is in that list.");
        }

        // A general "never ask the same question twice" was not enough (one question came back three
        // times in a call): the questions themselves, listed, are a concrete check.
        var asked = replies
            .SelectMany(r => Question().Matches(r).Select(m => m.Value.Trim()))
            .Where(q => q.Length > 1)
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .TakeLast(AskedQuestionsListed)
            .ToList();
        if (asked.Count > 0)
        {
            lines.Add(
                "- Questions you already asked in this call (never ask any of them again, not even in other words; " +
                "if the student did not answer one, let it go): " + string.Join(" | ", asked));
        }

        return lines.Count == 0
            ? null
            : "TURN STYLE for this reply (private; it wins over the general follow-up question rule):\n" + string.Join("\n", lines);
    }

    /// <summary>The first two words of a reply ("That sounds", "Great choice"), or the first word of a one-word opener ("Sure!").</summary>
    internal static string? Opening(string reply)
    {
        var firstClause = reply.Split(['!', '.', '?', ','], 2)[0];
        var words = Word().Matches(firstClause).Select(m => m.Value).Take(2).ToList();
        if (words.Count == 0)
            return null;
        return string.Join(' ', words);
    }
}
