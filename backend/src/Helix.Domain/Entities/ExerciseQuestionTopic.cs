namespace Helix.Domain.Entities;

/// <summary>
/// The learning topic one question of a class exercise practises (<c>grammar.past</c>), chosen by AI once the exercise is published,
/// so the answers a mentor returns can count toward the student's topics (learning-profile plan, slice 4.3). One row per question; a
/// question that changes (another <see cref="QuestionHash"/>) is tagged again. Maps to DB table: exercise_question_topics
/// </summary>
public class ExerciseQuestionTopic
{
    public long Id { get; set; }
    public long AssignmentId { get; set; }

    /// <summary>Stable question id inside <c>AssignmentExercise.DraftJson</c>.</summary>
    public string QuestionId { get; set; } = string.Empty;

    /// <summary>The question's content hash when it was tagged (<c>QuestionHasher</c>), so an edited question is tagged again.</summary>
    public string QuestionHash { get; set; } = string.Empty;

    /// <summary>
    /// A specific grammar, vocabulary or reading topic code; null when the question names none: a question the server does not grade (an
    /// essay, a fill-in), or one the AI could not place.
    /// </summary>
    public string? TopicCode { get; set; }

    /// <summary>The model that chose the topic; null when no AI was asked.</summary>
    public string? Model { get; set; }

    /// <summary>When the row was last checked against the exercise.</summary>
    public DateTimeOffset CheckedAt { get; set; }

    public virtual Assignment Assignment { get; set; } = null!;
}
