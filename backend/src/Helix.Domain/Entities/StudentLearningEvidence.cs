namespace Helix.Domain.Entities;

/// <summary>
/// One row of the learning evidence ledger: a single thing a student did (a placement, a self-study session, a graded
/// task) and what it says about one skill. The ledger only grows: the database refuses to change or delete a row, so the
/// state of a skill can always be rebuilt from it. The meaning of the columns lives in
/// <c>Helix.Application.Features.LearningCompanion</c>; this entity keeps them as plain values.
/// </summary>
public class StudentLearningEvidence
{
    public long Id { get; set; }
    public long StudentId { get; set; }

    /// <summary>Where the row came from. Free text owned by code, so a new source needs no migration.</summary>
    public string Source { get; set; } = "";

    /// <summary>Id of the original record, which makes the row traceable.</summary>
    public string SourceRef { get; set; } = "";

    /// <summary>One of the seven companion skills (Grammar, Vocabulary, Reading, ...).</summary>
    public string Skill { get; set; } = "";

    /// <summary>The specific point a row is about (a grammar rule), when it is about one.</summary>
    public string? DetailTag { get; set; }

    /// <summary>0 to 1. Null when nothing was scored.</summary>
    public decimal? ScoreRatio { get; set; }

    /// <summary>Final, Provisional or Engagement.</summary>
    public string Finality { get; set; } = "";

    /// <summary>How much the row counts. The policy decides it when the row is written and it is never recomputed.</summary>
    public decimal Weight { get; set; }

    /// <summary>The level a Final row supports for the skill. Never set on other rows.</summary>
    public string? CefrBand { get; set; }

    /// <summary>The student answered enough but showed no level yet, so the skill should be measured again.</summary>
    public bool NeedsRecheck { get; set; }

    /// <summary>Source-specific detail (counts per label, the levels a placement tested). Never used to compute a score.</summary>
    public string DetailJson { get; set; } = "{}";

    public DateTimeOffset OccurredAt { get; set; }
    public DateTimeOffset RecordedAt { get; set; }

    /// <summary>Unique per real-world event, so recording the same event twice writes one row.</summary>
    public string IdempotencyKey { get; set; } = "";
}
