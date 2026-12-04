using System.Text.RegularExpressions;
using Helix.Application.Features.AiPractice.DTOs;

namespace Helix.Application.Features.AiPractice.Common;

/// <summary>
/// Adds pronunciation-service (GOP) word and phone scores to a turn's feedback, using the
/// learner's original spelling of each word for display.
/// </summary>
public static partial class PronunciationFeedbackMerger
{
    // Same thresholds as the frontend PronunciationHeatmap legend (>=85 accurate, 60-84 notice, <60 practice).
    private const int GoodThreshold = 85;
    private const int WarningThreshold = 60;

    // Mirrors the tokenizer in pronunciation-service g2p_service.text_to_phonemes.
    [GeneratedRegex(@"[A-Za-z0-9']+")]
    private static partial Regex WordToken();

    public static bool ShouldAssess(GeminiRoleplayEvaluationResult evaluation)
    {
        if (AiCallPlan.IsLanguageBridge(evaluation.Feedback))
            return false;

        // Part of the transcript is a guess ("a y place" for "eight white plates"): scoring the audio
        // against words the learner never meant would report made-up sound errors.
        if (!string.IsNullOrWhiteSpace(evaluation.Feedback?.UnclearPhrase))
            return false;

        var transcript = evaluation.StudentTranscript?.Trim();
        return !string.IsNullOrEmpty(transcript)
               && !transcript.StartsWith('[')
               && WordToken().IsMatch(transcript);
    }

    public static AiTurnFeedbackDto Merge(AiTurnFeedbackDto feedback, PronunciationAssessmentResult gop)
    {
        if (gop.Words.Count == 0)
            return feedback;

        // GOP returns words upper-cased; show them as the learner's transcript spells them.
        var tokens = WordToken().Matches(gop.TargetText).Select(m => m.Value).ToList();
        var cursor = 0;
        var words = new List<AiWordPronunciationDto>(gop.Words.Count);

        foreach (var gopWord in gop.Words)
        {
            var key = gopWord.Word.ToUpperInvariant();
            var index = FindFrom(tokens, cursor, t => t.ToUpperInvariant() == key);
            var display = index >= 0 ? tokens[index] : key == "I" ? "I" : gopWord.Word.ToLowerInvariant();
            if (index >= 0)
                cursor = index + 1;

            var score = ToScore(gopWord.Score);
            var status = ToUiStatus(score);
            var phones = gopWord.Phones
                .Select(p => new AiPhonePronunciationDto(p.Phone, ToScore(p.AccuracyScore), ToUiStatus(ToScore(p.AccuracyScore))))
                .ToList();

            // Name a sound only when the scorer is reliable for it with Vietnamese speakers.
            string? issue = null;
            var weakest = phones
                .Where(p => p.Score < WarningThreshold && PronunciationSessionStats.ReliablePhones.Contains(p.Phone))
                .MinBy(p => p.Score);
            if (status != "good" && weakest is not null)
                issue = $"Âm /{weakest.Phone}/ trong từ này chưa rõ.";

            words.Add(new AiWordPronunciationDto(
                display,
                score,
                status,
                issue,
                phones.Count > 0 ? $"/{string.Concat(phones.Select(p => p.Phone))}/" : null,
                phones));
        }

        return feedback with
        {
            // The turn score is the measured one (Gemini no longer guesses a score).
            Score = ToScore(gop.OverallScore),
            Words = words,
            PronunciationScores = new AiPronunciationScoresDto(
                ToScore(gop.OverallScore),
                ToScore(gop.FluencyScore),
                ToScore(gop.CompletenessScore),
                Math.Round(gop.SpeechRateSps, 2),
                Math.Round(gop.DurationSeconds, 2),
                gop.TargetText,
                Reliability: gop.Reliability is PronunciationReliability.Reliable or PronunciationReliability.Uncertain
                    ? gop.Reliability
                    : PronunciationReliability.Unverified)
        };
    }

    private static int FindFrom<T>(IReadOnlyList<T> items, int start, Func<T, bool> predicate)
    {
        for (var i = start; i < items.Count; i++)
        {
            if (predicate(items[i]))
                return i;
        }
        return -1;
    }

    private static int ToScore(double value) =>
        (int)Math.Round(Math.Clamp(double.IsFinite(value) ? value : 0, 0, 100));

    private static string ToUiStatus(int score) =>
        score >= GoodThreshold ? "good" : score >= WarningThreshold ? "warning" : "bad";
}
