namespace Helix.Domain.Entities;

/// <summary>
/// One question given in a self-study session, with its answer. The question is kept as a copy of exactly what the student saw,
/// because a draft can still be edited in place and the history must not change with it.
/// </summary>
public class SelfStudyItem
{
    public long Id { get; set; }
    public long SessionId { get; set; }

    /// <summary>1-based place in the session.</summary>
    public int Position { get; set; }

    public long QuestionVersionId { get; set; }

    /// <summary>The question's family: an edited version of a question counts as already seen.</summary>
    public long FamilyId { get; set; }

    /// <summary>Approved, or AiDraft (an AI question nobody has reviewed yet).</summary>
    public string Source { get; set; } = "";

    /// <summary>The student had already been given this question's family: practice, but not a measurement.</summary>
    public bool IsReview { get; set; }

    /// <summary>The knowledge point of the question when it was given, if it had one.</summary>
    public string? DetailLabel { get; set; }
    public string? DetailLabelKey { get; set; }

    /// <summary>Prompt, options, answer key and explanation as given. Never sent whole before the question is answered.</summary>
    public string SnapshotJson { get; set; } = "{}";

    /// <summary>The chosen option keys. Null until answered; <see cref="IsCorrect"/> and <see cref="AnsweredAt"/> are set with it.</summary>
    public string? SelectedKeysJson { get; set; }
    public bool? IsCorrect { get; set; }
    public DateTimeOffset? AnsweredAt { get; set; }

    public virtual SelfStudySession Session { get; set; } = null!;
}
