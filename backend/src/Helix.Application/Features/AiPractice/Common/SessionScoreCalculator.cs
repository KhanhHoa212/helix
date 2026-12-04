using System.Text.RegularExpressions;
using Helix.Application.Features.AiPractice.DTOs;

namespace Helix.Application.Features.AiPractice.Common;

/// <summary>Scores of a call report, computed from measured data only. A part is null when the call gave nothing to measure it on.</summary>
public sealed record SessionScores(
    int Overall,
    int? Pronunciation,
    int? Fluency,
    int? Grammar,
    int? Goals,
    int GrammarCheckedTurns,
    int GrammarCleanTurns);

/// <summary>
/// The call report's scores, the same every time for the same call (Gemini used to guess them):
/// <list type="bullet">
/// <item>Pronunciation / Fluency: the acoustic (GOP) session averages, weighted by words.</item>
/// <item>Grammar: share of the learner's English sentences (3+ words, clearly heard) that needed no correction.</item>
/// <item>Goals: share of the call's goals reached.</item>
/// </list>
/// Overall is the weighted mean of the parts present (missing parts are left out, not counted as 0).
/// </summary>
public static partial class SessionScoreCalculator
{
    public const double PronunciationWeight = 0.30;
    public const double FluencyWeight = 0.20;
    public const double GrammarWeight = 0.30;
    public const double GoalsWeight = 0.20;

    /// <summary>"Yes." or "OK, thanks" cannot show grammar: shorter sentences are not counted.</summary>
    private const int MinWordsForGrammar = 3;

    [GeneratedRegex(@"[A-Za-z]+(?:'[A-Za-z]+)?")]
    private static partial Regex WordToken();

    public static SessionScores Compute(
        AiSessionPronunciationDto? pronunciation,
        IEnumerable<(string Content, AiTurnFeedbackDto? Feedback)> userTurns,
        IReadOnlyCollection<AiCallPlan.ObjectiveState> objectives)
    {
        var checkedTurns = 0;
        var cleanTurns = 0;
        foreach (var (content, feedback) in userTurns)
        {
            if (!CountsForGrammar(content, feedback))
                continue;
            checkedTurns++;
            if (string.IsNullOrWhiteSpace(feedback!.CorrectedSentence) || SameWords(content, feedback.CorrectedSentence))
                cleanTurns++;
        }

        int? grammar = checkedTurns > 0 ? Percent(cleanTurns, checkedTurns) : null;
        int? goals = objectives.Count > 0 ? Percent(objectives.Count(o => o.Completed), objectives.Count) : null;
        int? clear = pronunciation?.AverageScore;
        int? fluency = pronunciation?.AverageFluency;

        var parts = new List<(int Score, double Weight)>();
        if (clear is { } c) parts.Add((c, PronunciationWeight));
        if (fluency is { } f) parts.Add((f, FluencyWeight));
        if (grammar is { } g) parts.Add((g, GrammarWeight));
        if (goals is { } o) parts.Add((o, GoalsWeight));

        var overall = parts.Count == 0
            ? 0
            : (int)Math.Round(parts.Sum(p => p.Score * p.Weight) / parts.Sum(p => p.Weight));

        return new SessionScores(overall, clear, fluency, grammar, goals, checkedTurns, cleanTurns);
    }

    /// <summary>
    /// An English turn that was heard clearly and is long enough to show grammar. Vietnamese / mixed
    /// turns and turns with an unclear part (no correction is offered for those) are left out.
    /// </summary>
    private static bool CountsForGrammar(string content, AiTurnFeedbackDto? feedback)
    {
        if (feedback is null || feedback.Inappropriate || feedback.UsedHint || string.Equals(content, AiCallPlan.NoSpeechTranscript, StringComparison.Ordinal))
            return false;
        if (!string.IsNullOrWhiteSpace(feedback.DetectedLanguage) &&
            !string.Equals(feedback.DetectedLanguage, "en", StringComparison.OrdinalIgnoreCase))
            return false;
        if (!string.IsNullOrWhiteSpace(feedback.UnclearPhrase))
            return false;
        return WordToken().Matches(content).Count >= MinWordsForGrammar;
    }

    /// <summary>A "correction" that only changes case or punctuation is no correction.</summary>
    private static bool SameWords(string said, string corrected) =>
        WordToken().Matches(said).Select(m => m.Value.ToLowerInvariant())
            .SequenceEqual(WordToken().Matches(corrected).Select(m => m.Value.ToLowerInvariant()));

    private static int Percent(int part, int whole) => (int)Math.Round(100.0 * part / whole);
}
