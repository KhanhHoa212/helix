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
/// The call report's scores:
/// <list type="bullet">
/// <item>Pronunciation / Fluency: the acoustic (GOP) session averages, weighted by words.</item>
/// <item>Grammar: Gemini's grammar and lexical accuracy score (0-100) across the learner's English turns.</item>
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

    [GeneratedRegex(@"[A-Za-z]+(?:'[A-Za-z]+)?")]
    private static partial Regex WordToken();

    public static SessionScores Compute(
        AiSessionPronunciationDto? pronunciation,
        IEnumerable<(string Content, AiTurnFeedbackDto? Feedback)> userTurns,
        IReadOnlyCollection<AiCallPlan.ObjectiveState> objectives,
        int? geminiGrammarScore = null)
    {
        var englishTurns = 0;
        foreach (var (content, feedback) in userTurns)
        {
            if (CountsAsEnglishTurn(content, feedback))
                englishTurns++;
        }

        int? grammar = englishTurns > 0 && geminiGrammarScore is { } raw
            ? Math.Clamp(raw, 0, 100)
            : null;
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

        return new SessionScores(overall, clear, fluency, grammar, goals, englishTurns, 0);
    }

    /// <summary>
    /// A heard English turn that Gemini can evaluate for grammar. Silence, Vietnamese/mixed turns,
    /// and turns flagged as inappropriate are left out.
    /// </summary>
    private static bool CountsAsEnglishTurn(string content, AiTurnFeedbackDto? feedback)
    {
        if (string.IsNullOrWhiteSpace(content) || string.Equals(content, AiCallPlan.NoSpeechTranscript, StringComparison.Ordinal))
            return false;
        if (feedback?.Inappropriate == true)
            return false;
        if (!string.IsNullOrWhiteSpace(feedback?.DetectedLanguage) &&
            !string.Equals(feedback.DetectedLanguage, "en", StringComparison.OrdinalIgnoreCase))
            return false;
        return WordToken().IsMatch(content);
    }

    private static int Percent(int part, int whole) => (int)Math.Round(100.0 * part / whole);
}
