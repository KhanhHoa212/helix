using Helix.Application.Features.AiPractice.DTOs;

namespace Helix.Application.Features.AiPractice.Common;

/// <summary>
/// Aggregates the per-turn GOP scores of a session into session-level pronunciation stats,
/// and turns sounds that were weak repeatedly into trackable "Pronunciation" mistakes.
/// </summary>
public static class PronunciationSessionStats
{
    /// <summary>A phone sample below this is a weak attempt (same line as the heatmap's "needs practice").</summary>
    private const int WeakPhoneScore = 60;

    /// <summary>One bad sample can be noise; a sound must be weak at least this often to be reported.</summary>
    private const int MinWeakCount = 2;

    private const int MaxWeakSounds = 3;
    private const int MaxExampleWords = 3;

    public static AiSessionPronunciationDto? Build(IEnumerable<AiTurnFeedbackDto?> userTurnFeedback)
    {
        var scored = userTurnFeedback
            .Where(f => f?.PronunciationScores is not null)
            .Select(f => f!)
            .ToList();
        if (scored.Count == 0)
            return null;

        var samples = scored
            .SelectMany(f => f.Words ?? [])
            .SelectMany(w => (w.Phones ?? []).Select(p => (Phone: p.Phone, p.Score, w.Word)))
            .Where(s => !string.IsNullOrWhiteSpace(s.Phone))
            .ToList();

        var weakSounds = samples
            .GroupBy(s => s.Phone)
            .Select(group =>
            {
                var weak = group.Where(s => s.Score < WeakPhoneScore).ToList();
                return new
                {
                    Phone = group.Key,
                    Average = (int)Math.Round(group.Average(s => s.Score)),
                    WeakCount = weak.Count,
                    Examples = weak
                        .OrderBy(s => s.Score)
                        .Select(s => s.Word)
                        .Distinct(StringComparer.OrdinalIgnoreCase)
                        .Take(MaxExampleWords)
                        .ToList()
                };
            })
            .Where(x => x.WeakCount >= MinWeakCount)
            .OrderByDescending(x => x.WeakCount)
            .ThenBy(x => x.Average)
            .Take(MaxWeakSounds)
            .Select(x => new AiWeakSoundDto(x.Phone, x.Average, x.WeakCount, x.Examples))
            .ToList();

        return new AiSessionPronunciationDto(
            AverageScore: (int)Math.Round(scored.Average(f => f.PronunciationScores!.OverallScore)),
            AverageFluency: (int)Math.Round(scored.Average(f => f.PronunciationScores!.FluencyScore)),
            ScoredTurns: scored.Count,
            WeakSounds: weakSounds);
    }

    /// <summary>Tag used to deduplicate a sound across sessions in the learning memory.</summary>
    public static string RuleTag(string phone) => $"pronunciation:/{phone}/";

    /// <summary>
    /// Weak sounds as mistakes for the learning memory / mistake workout. Explanations are in
    /// Vietnamese like the rest of the learner-facing coaching.
    /// </summary>
    public static IReadOnlyList<GeminiExtractedMistake> ToMistakes(AiSessionPronunciationDto stats) =>
        stats.WeakSounds
            .Select(sound =>
            {
                var examples = string.Join(", ", sound.ExampleWords);
                return new GeminiExtractedMistake(
                    MistakeType: "Pronunciation",
                    OriginalExcerpt: examples,
                    CorrectedExcerpt: $"/{sound.Phone}/ trong: {examples}",
                    Explanation: $"Âm /{sound.Phone}/ chưa chuẩn (trung bình {sound.AverageScore}/100, yếu {sound.WeakCount} lần), ví dụ: {examples}. Nghe mẫu rồi luyện chậm từng từ.",
                    GrammarRuleTag: RuleTag(sound.Phone));
            })
            .ToList();
}
