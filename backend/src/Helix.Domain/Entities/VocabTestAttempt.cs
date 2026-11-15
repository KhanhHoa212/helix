namespace Helix.Domain.Entities;

/// <summary>
/// A server-built vocabulary test. Questions and answers stay on the server; the browser
/// only sends choices, and coins are worked out here when the test is finished.
/// </summary>
public class VocabTestAttempt
{
    public Guid Id { get; set; }
    public long StudentId { get; set; }
    public int ListNo { get; set; }
    public int LessonNo { get; set; }
    public DateOnly StudyDate { get; set; }
    /// <summary>Serialized questions, correct answers and the student's recorded answers.</summary>
    public string QuestionsJson { get; set; } = "[]";
    public int QuestionCount { get; set; }
    public int CorrectCount { get; set; }
    public bool Finished { get; set; }
    public bool Perfect { get; set; }
    public int Coins { get; set; }
    public bool Paid { get; set; }
    public DateTimeOffset StartedAt { get; set; }
    public DateTimeOffset? FinishedAt { get; set; }
}
