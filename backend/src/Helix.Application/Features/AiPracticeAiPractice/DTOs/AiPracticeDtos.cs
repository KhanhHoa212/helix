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
    string? LastMentorFeedback);

public sealed record AiTurnFeedbackDto(
    int Score,
    string? GrammarNote,
    string? PronunciationNote,
    string? CorrectedSentence);

public sealed record AiConversationTurnDto(
    string Id,
    string Role,
    string Content,
    DateTimeOffset CreatedAt,
    string? AudioUrl,
    AiTurnFeedbackDto? Feedback,
    IReadOnlyList<string>? SuggestedReplies);

public sealed record AiPracticeSessionDto(
    long Id,
    string ScenarioId,
    string ScenarioTitle,
    string CefrLevel,
    string TargetSkillName,
    IReadOnlyList<AiConversationTurnDto> Turns);

public sealed record AiQuestionOptionDto(string Id, string Content);

public sealed record AiWorkoutQuestionDto(
    string Id,
    string SkillAreaName,
    string Type,
    string Prompt,
    IReadOnlyList<AiQuestionOptionDto> Options,
    IReadOnlyList<string> AcceptedAnswers,
    string Explanation);

public sealed record AiRoleplayPromptContext(
    string CefrLevel,
    string ScenarioTitle,
    string AiRole,
    string WeakSkillName,
    IReadOnlyList<string> LearningGoals,
    IReadOnlyList<string> ActiveWeaknesses,
    IReadOnlyList<(string Role, string Content)> RecentTurns);

public sealed record GeminiRoleplayEvaluationResult(
    string StudentTranscript,
    AiTurnFeedbackDto Feedback,
    string AiReplyText,
    IReadOnlyList<string> SuggestedReplies,
    string? DetectedWeaknessToTrack);