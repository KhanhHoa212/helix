namespace Helix.Domain.Entities;

/// <summary>
/// One finished listening quiz by a student. Kept by video (not by quiz), so the student's history
/// stays even if a quiz is written again after students report its questions.
/// </summary>
public class ListeningQuizAttempt
{
    public long Id { get; set; }
    public long StudentId { get; set; }
    public User Student { get; set; } = null!;

    /// <summary>YouTube 11-character video id.</summary>
    public string VideoId { get; set; } = string.Empty;

    /// <summary>
    /// The quiz this attempt grades (from its answer key). Unique per student, so the same quiz cannot be saved twice
    /// to raise the best score or the number of attempts. Null for attempts saved before it was kept.
    /// </summary>
    public string? QuizId { get; set; }

    public int TotalQuestions { get; set; }
    /// <summary>Answered right on the first try.</summary>
    public int FirstTryCorrect { get; set; }
    /// <summary>Right on the first try or after listening again.</summary>
    public int FinalCorrect { get; set; }

    /// <summary>Per question: the choices made and whether they were right.</summary>
    public string AnswersJson { get; set; } = "[]";

    public DateTimeOffset CreatedAt { get; set; }
}
