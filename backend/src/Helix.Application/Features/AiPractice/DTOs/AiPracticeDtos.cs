namespace Helix.Application.Features.AiPractice.DTOs;

public sealed record SkillHighlightDto(long Id, string Name, int Percent);

public sealed record StudentAiContextSummaryDto(
    string EffectiveCefrLevel,
    string EffectiveCourseLevel,
    IReadOnlyList<string> LearningGoals,
    IReadOnlyList<string> DeviceAvailability,
    SkillHighlightDto? StrongestSkill,
    SkillHighlightDto? WeakestSkill,
    IReadOnlyList<string> ActiveWeaknesses,
    string? LastMentorFeedback,
    int StreakDays = 0,
    IReadOnlyList<int>? WeeklyActiveDays = null,
    Helix.Application.Features.AdaptivePlacement.AdaptivePlacementResult? PlacementEvidence = null);

public sealed record AiWordPronunciationDto(
    string Word,
    int Score,
    string Status, // "good" | "warning" | "bad"
    string? Issue = null,
    string? TargetIpa = null,
    string? ActualIpa = null);

public sealed record AiTurnFeedbackDto(
    int Score,
    string? GrammarNote,
    string? PronunciationNote,
    string? CorrectedSentence,
    IReadOnlyList<AiWordPronunciationDto>? Words = null,
    string? VietnameseMistakeClinic = null,
    string? RetryComparisonNote = null,
    string? DetectedLanguage = "en");

public sealed record AiConversationTurnDto(
    string Id,
    string Role,
    string Content,
    DateTimeOffset CreatedAt,
    string? AudioUrl,
    AiTurnFeedbackDto? Feedback,
    IReadOnlyList<string>? SuggestedReplies,
    long? RetryOfTurnId = null);

public sealed record AiPracticeSessionDto(
    long Id,
    string ScenarioId,
    string ScenarioTitle,
    string CefrLevel,
    string TargetSkillName,
    IReadOnlyList<AiConversationTurnDto> Turns,
    string Status = "Active",
    int? OverallScore = null,
    DateTimeOffset? CompletedAt = null);

public sealed record AiQuestionOptionDto(string Id, string Content);

public sealed record AiWorkoutQuestionDto(
    string Id,
    string SkillAreaName,
    string Type,
    string Prompt,
    IReadOnlyList<AiQuestionOptionDto> Options,
    IReadOnlyList<string> AcceptedAnswers,
    string Explanation,
    string? MistakeId = null,
    string? GrammarRuleTag = null,
    DateTimeOffset? SourceSessionCreatedAt = null);

public sealed record AiRoleplayPromptContext(
    string CefrLevel,
    string ScenarioTitle,
    string AiRole,
    string WeakSkillName,
    IReadOnlyList<string> LearningGoals,
    IReadOnlyList<string> ActiveWeaknesses,
    IReadOnlyList<(string Role, string Content)> RecentTurns,
    bool IsRetry = false,
    string? TargetSentenceForRetry = null,
    string? PreviousMistakeNote = null);

public sealed record GeminiRoleplayEvaluationResult(
    string StudentTranscript,
    AiTurnFeedbackDto Feedback,
    string AiReplyText,
    IReadOnlyList<string> SuggestedReplies,
    string? DetectedWeaknessToTrack);

public sealed class AiRecordedMistakeItem
{
    public string Id { get; set; } = Guid.NewGuid().ToString("N");
    public long SessionId { get; set; }
    public string MistakeType { get; set; } = "Grammar"; // Grammar | Vocabulary | Pronunciation
    public string OriginalExcerpt { get; set; } = string.Empty;
    public string CorrectedExcerpt { get; set; } = string.Empty;
    public string Explanation { get; set; } = string.Empty;
    public string GrammarRuleTag { get; set; } = string.Empty;
    public string MasteryStatus { get; set; } = "New"; // New | Reviewing | Mastered
    public int PracticeCount { get; set; } = 0;
    public int CorrectCount { get; set; } = 0;
    public int ConsecutiveCorrectCount { get; set; } = 0;
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset? LastPracticedAt { get; set; }
}

public sealed class LearningMemoryPayload
{
    public List<string> ActiveWeaknesses { get; set; } = [];
    public string? LastMentorFeedback { get; set; }
    public List<AiRecordedMistakeItem> RecordedMistakes { get; set; } = [];
}

public sealed record GeminiSessionSummaryResult(
    int OverallScore,
    int FluencyScore,
    int AccuracyScore,
    string EncouragingFeedback,
    IReadOnlyList<GeminiExtractedMistake> ExtractedMistakes);

public sealed record GeminiExtractedMistake(
    string MistakeType,
    string OriginalExcerpt,
    string CorrectedExcerpt,
    string Explanation,
    string GrammarRuleTag);

public sealed record AiSessionSummaryDto(
    long SessionId,
    bool IsAbandoned,
    int OverallScore,
    int FluencyScore,
    int AccuracyScore,
    string EncouragingFeedback,
    IReadOnlyList<AiRecordedMistakeItem> NewMistakes,
    IReadOnlyList<AiRecordedMistakeItem> AllUnmasteredMistakes);

public sealed record WorkoutAnswerResultItem(string MistakeId, bool IsCorrect);

public sealed record WorkoutMasteryUpdateSummaryDto(
    int TotalSubmitted,
    int MasteredCount,
    int ReviewingCount,
    IReadOnlyList<string> NewlyMasteredTags);

public sealed record StudentAiPracticeSessionSummaryDto(
    long Id,
    string ScenarioId,
    string ScenarioTitle,
    string AiRole,
    string CefrLevel,
    string TargetSkillName,
    string Status,
    int? OverallScore,
    int TurnsCount,
    DateTimeOffset CreatedAt,
    DateTimeOffset? CompletedAt);

public sealed record StudentAiPracticeSessionDetailDto(
    long Id,
    string ScenarioId,
    string ScenarioTitle,
    string AiRole,
    string CefrLevel,
    string TargetSkillName,
    string Status,
    int? OverallScore,
    DateTimeOffset CreatedAt,
    DateTimeOffset? CompletedAt,
    IReadOnlyList<AiConversationTurnDto> Turns,
    AiSessionSummaryDto? Summary);

public static class StudentAiMemoryHelper
{
    public static string Truncate(string? value, int maxLength)
    {
        if (string.IsNullOrWhiteSpace(value)) return string.Empty;
        var trimmed = value.Trim();
        return trimmed.Length <= maxLength ? trimmed : trimmed[..maxLength];
    }

    public static void SmartEvictMistakes(List<AiRecordedMistakeItem> mistakes, int maxAllowed = 30)
    {
        if (mistakes.Count <= maxAllowed) return;

        // 1. Evict oldest Mastered mistakes first
        var mastered = mistakes
            .Where(m => string.Equals(m.MasteryStatus, "Mastered", StringComparison.OrdinalIgnoreCase))
            .OrderBy(m => m.CreatedAt)
            .ToList();

        while (mistakes.Count > maxAllowed && mastered.Count > 0)
        {
            var toRemove = mastered[0];
            mastered.RemoveAt(0);
            mistakes.Remove(toRemove);
        }

        // 2. If still over limit, evict oldest mistakes overall
        while (mistakes.Count > maxAllowed)
        {
            var oldest = mistakes.OrderBy(m => m.CreatedAt).First();
            mistakes.Remove(oldest);
        }
    }
}
