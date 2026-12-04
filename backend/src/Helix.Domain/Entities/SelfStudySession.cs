using Helix.Domain.Common;

namespace Helix.Domain.Entities;

/// <summary>
/// One self-study sitting on one skill: the questions it was given (<see cref="Items"/>) and how it ended. The meaning of the
/// values lives in <c>Helix.Application.Features.SelfStudy</c>; this entity keeps them as plain values.
/// </summary>
public class SelfStudySession : IHasUpdatedAt
{
    public long Id { get; set; }
    public long StudentId { get; set; }

    /// <summary>The companion skill practised: Grammar, Vocabulary or Reading.</summary>
    public string Skill { get; set; } = "";

    /// <summary>The CEFR level the questions were picked at. It never changes the level in the student's profile.</summary>
    public string PracticeLevel { get; set; } = "";

    /// <summary>The weak point the student asked to work on, as a label key. Null when none was asked for.</summary>
    public string? FocusLabelKey { get; set; }

    /// <summary>Why the session was suggested (a recommendation reason), or that the student chose the skill.</summary>
    public string ReasonCode { get; set; } = "";

    /// <summary>The reading passage as it was given (title and text). Null for a session without a passage.</summary>
    public string? PassageJson { get; set; }

    /// <summary>InProgress, Completed or Abandoned.</summary>
    public string Status { get; set; } = "";

    public int QuestionCount { get; set; }
    public int CorrectCount { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset UpdatedAt { get; set; }

    /// <summary>When the session stopped being open (completed or abandoned).</summary>
    public DateTimeOffset? EndedAt { get; set; }

    public virtual ICollection<SelfStudyItem> Items { get; set; } = new List<SelfStudyItem>();
}
