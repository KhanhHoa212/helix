using Helix.Domain.Common;

namespace Helix.Domain.Entities;

/// <summary>
/// The overall summary an AI wrote of a student's strengths and weaknesses, in one language, from the evidence pack whose fingerprint it
/// keeps (docs/development/proficiency-profile-plan.md, PP5). One row per student and language: writing a new summary replaces it. The
/// row is current while <see cref="EvidenceFingerprint"/> and <see cref="PromptVersion"/> match what the system would ask with today.
/// </summary>
public class StudentProficiencySummary : BaseEntity
{
    public long StudentId { get; set; }
    public string Language { get; set; } = "en";
    /// <summary>Generating while a request holds <see cref="LeaseUntil"/>; Completed or Failed afterwards.</summary>
    public string Status { get; set; } = "Generating";
    public string PromptVersion { get; set; } = "";
    public string EvidenceFingerprint { get; set; } = "";
    public string SummaryJson { get; set; } = "{}";
    public string Model { get; set; } = "";
    public string? ErrorCode { get; set; }
    public DateTimeOffset? LeaseUntil { get; set; }
    public DateTimeOffset? FinishedAt { get; set; }
}
