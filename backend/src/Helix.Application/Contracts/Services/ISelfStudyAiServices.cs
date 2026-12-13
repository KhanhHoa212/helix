namespace Helix.Application.Contracts.Services;

/// <summary>
/// What the writer is told. Never a name, a goal, a student's answers or a placement question: only the skill, the level,
/// knowledge-point names from the self-study bank and self-study questions it must not repeat.
/// </summary>
/// <param name="Labels">The only labels the writer may use: the bank's, then the general label of each topic.</param>
/// <param name="Focus">Labels of <paramref name="Labels"/> the student needs most (weak points, topics said wrong when speaking).</param>
public sealed record SelfStudyWriteRequest(
    string Skill,
    string Level,
    int Count,
    IReadOnlyList<string> Labels,
    IReadOnlyList<string> Avoid,
    IReadOnlyList<string>? Focus = null);

/// <summary>One question as the writer returned it, before any check. Every field may be missing.</summary>
public sealed record SelfStudyWrittenQuestion(
    string? Prompt,
    IReadOnlyList<string?>? Options,
    string? CorrectAnswer,
    string? Label,
    string? RationaleVi,
    string? CommonMistakeVi);

/// <param name="ExecutionStatus">Succeeded or Failed.</param>
public sealed record SelfStudyWriteResult(
    string ExecutionStatus,
    string Model,
    string PromptVersion,
    IReadOnlyList<SelfStudyWrittenQuestion> Questions,
    string? ErrorCode = null);

/// <summary>Writes new self-study Grammar and Vocabulary questions.</summary>
public interface ISelfStudyQuestionWriter
{
    Task<SelfStudyWriteResult> WriteAsync(SelfStudyWriteRequest request, CancellationToken cancellationToken = default);
}

/// <summary>A question's sentence with one option filled into its blank. The id says nothing about the question or option.</summary>
public sealed record SelfStudyJudgedSentence(string Id, string Sentence);

/// <param name="Acceptable">For every sentence asked about, whether a careful teacher would accept it.</param>
public sealed record SelfStudyJudgeResult(
    string ExecutionStatus,
    string Model,
    string PromptVersion,
    IReadOnlyDictionary<string, bool> Acceptable,
    string? ErrorCode = null);

/// <summary>
/// Hands a queued self-study AI job to the background worker of this API process. Only the process that queued a job runs it:
/// no process looks for other processes' jobs, so a developer machine on the shared database never picks up someone else's work.
/// </summary>
public interface ISelfStudyAiQueue
{
    /// <summary>Runs a job already saved as Queued.</summary>
    void Enqueue(long jobId);

    /// <summary>
    /// Checks later, off the student's request, whether the student is running out of questions of this skill, and queues a job if
    /// so. Costs the request nothing.
    /// </summary>
    void RequestCheck(long studentId, string skill, int questionCount);

    /// <summary>
    /// The student opened self-study: checks, off the request, whether this skill is running out, so new questions are written
    /// before the next session starts rather than after. At most once in a while per student and skill; the check uses the size
    /// of the student's latest session of the skill.
    /// </summary>
    void RequestWarmUp(long studentId, string skill);
}

/// <summary>
/// Judges sentences one by one, without knowing which option was meant to be right. A question whose blank accepts more than one
/// option (or none) is ambiguous however good the intended answer is.
/// </summary>
public interface ISelfStudyOptionJudge
{
    Task<SelfStudyJudgeResult> JudgeAsync(IReadOnlyList<SelfStudyJudgedSentence> sentences,
        CancellationToken cancellationToken = default);
}
