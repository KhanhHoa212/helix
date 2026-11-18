namespace Helix.Domain.Entities;

/// <summary>
/// A student saying one AI-written quiz question has a problem. Enough reports from different
/// students hide the question; reports are removed with their quiz.
/// </summary>
public class ListeningQuestionReport
{
    public long Id { get; set; }

    public long QuizId { get; set; }
    public ListeningQuiz Quiz { get; set; } = null!;

    /// <summary>Question id inside the quiz (q1, q2 ...).</summary>
    public string QuestionId { get; set; } = string.Empty;

    public long StudentId { get; set; }
    public User Student { get; set; } = null!;

    /// <summary>wrong_answer, not_in_video or unclear.</summary>
    public string Reason { get; set; } = string.Empty;

    public DateTimeOffset CreatedAt { get; set; }
}
