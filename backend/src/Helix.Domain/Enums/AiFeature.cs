namespace Helix.Domain.Enums;

/// <summary>
/// The AI tasks reported on the Admin AI usage pages; the declaration order is the report order.
/// Content-free; used by <c>ai_usage_events</c> (stored as snake_case text).
/// </summary>
public enum AiFeature
{
    AcademicAssistant = 0,
    ExerciseExtraction,
    /// <summary>The learning topic of each question of a published class exercise (learning-profile slice 4.3).</summary>
    ExerciseTopicTagging,
    QuestionExplanation,
    CatalogGeneration,
    CatalogCompletion,
    CatalogReview,
    PlacementFeedback,
    ProficiencySummary,
    SubmissionFeedback,
    PracticeConversation,
    PracticeSummary,
    SkillWorkout,
    MistakeWorkout,
    DictationDeck,
    ListeningQuiz,
    PronunciationScoring,
    SpeechSynthesis
}
