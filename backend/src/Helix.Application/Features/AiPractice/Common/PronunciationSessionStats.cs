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

    /// <summary>
    /// A sound is only judged on enough samples, and only when it is weak most of the time: about
    /// 15% of correct phones score below 60 anyway, so "weak twice" flagged almost every common
    /// sound of a call. With 5 samples and half of them weak, a correctly said sound is flagged
    /// about 3% of the time.
    /// </summary>
    private const int MinSamples = 5;
    private const double MinWeakRate = 0.5;

    private const int MaxWeakSounds = 3;
    private const int MaxExampleWords = 3;

    /// <summary>
    /// Sounds whose GOP score tells Vietnamese learners' errors apart from correct speech: raw GOP
    /// AUC >= 0.83 on the Vietnamese speakers of L2-ARCTIC (services/speaking-eval l2arctic_analyze.py;
    /// /ʃ/ 0.98, /f/ 0.94, /ɹ/ 0.92, /l/ 0.91, /s/ 0.90, /n/ 0.89, /k/ 0.88, /z/ /iː/ 0.85, /oʊ/ 0.85,
    /// /ɡ/ 0.85, /v/ 0.84, /t/ 0.84). Others, though common errors (/θ/ 0.77, /ð/ 0.73, /ɪ/ 0.71,
    /// /æ/ /ɛ/ 0.60, /ʊ/ 0.58, /ɚ/ 0.56), are scored too unreliably to tell a learner they are weak.
    /// </summary>
    public static readonly IReadOnlySet<string> ReliablePhones = new HashSet<string>(StringComparer.Ordinal)
    {
        "ʃ", "f", "ɹ", "l", "s", "n", "k", "z", "iː", "oʊ", "ɡ", "v", "t"
    };

    public static AiSessionPronunciationDto? Build(IEnumerable<AiTurnFeedbackDto?> userTurnFeedback)
    {
        // An "uncertain" turn (the quality gate saw the recording not fit its transcript) stays visible on its own card but must not
        // move the session scores, the weak sounds or the level. Reliable and unverified results count.
        var scored = userTurnFeedback
            .Where(f => f?.PronunciationScores is { } s && s.Reliability != PronunciationReliability.Uncertain)
            .Select(f => f!)
            .ToList();
        if (scored.Count == 0)
            return null;

        var samples = scored
            .SelectMany(f => f.Words ?? [])
            .SelectMany(w => (w.Phones ?? []).Select(p => (Phone: p.Phone, p.Score, w.Word)))
            .Where(s => ReliablePhones.Contains(s.Phone))
            .ToList();

        var weakSounds = samples
            .GroupBy(s => s.Phone)
            .Select(group =>
            {
                var weak = group.Where(s => s.Score < WeakPhoneScore).ToList();
                return new
                {
                    Phone = group.Key,
                    Samples = group.Count(),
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
            .Where(x => x.Samples >= MinSamples && x.WeakCount >= x.Samples * MinWeakRate)
            .OrderByDescending(x => (double)x.WeakCount / x.Samples)
            .ThenBy(x => x.Average)
            .Take(MaxWeakSounds)
            .Select(x => new AiWeakSoundDto(x.Phone, x.Average, x.WeakCount, x.Examples))
            .ToList();

        // Weighted by words: a one-word "Yes" must not count as much as a 15-word answer.
        double Weight(AiTurnFeedbackDto f) => Math.Max(1, f.Words?.Count ?? 1);
        var totalWeight = scored.Sum(Weight);

        return new AiSessionPronunciationDto(
            AverageScore: (int)Math.Round(scored.Sum(f => f.PronunciationScores!.OverallScore * Weight(f)) / totalWeight),
            AverageFluency: (int)Math.Round(scored.Sum(f => f.PronunciationScores!.FluencyScore * Weight(f)) / totalWeight),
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
