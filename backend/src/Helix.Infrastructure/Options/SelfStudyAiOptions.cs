using Helix.Application.Features.SelfStudy.Ai;

namespace Helix.Infrastructure.Options;

/// <summary>
/// The <c>SelfStudyAi</c> section. AI questions for self-study are off unless <see cref="Enabled"/> is true: on, this API writes AI
/// drafts into the shared self-study bank, so turn it on only where the team agreed.
/// </summary>
public sealed class SelfStudyAiOptions
{
    public const string SectionName = "SelfStudyAi";

    public bool Enabled { get; set; }

    /// <summary>The model that writes questions. Empty = <c>Gemini:Model</c>.</summary>
    public string? Model { get; set; }

    /// <summary>The model that judges every option in the blank. Empty = <c>Gemini:Model</c>.</summary>
    public string? JudgeModel { get; set; }

    public int? UnseenThreshold { get; set; }
    public int? MaxDraftsPerCell { get; set; }
    public int? MaxJobsPerStudentPerDay { get; set; }
    public int? JobTimeoutSeconds { get; set; }
    public int? ProviderCooldownMinutes { get; set; }

    /// <summary>The policy the application reads, with every unset number at its default and every number kept in a sane range.</summary>
    public SelfStudyAiPolicy ToPolicy()
    {
        var defaults = new SelfStudyAiPolicy();
        return defaults with
        {
            Enabled = Enabled,
            UnseenThreshold = Math.Clamp(UnseenThreshold ?? defaults.UnseenThreshold, 1, 100),
            MaxDraftsPerCell = Math.Clamp(MaxDraftsPerCell ?? defaults.MaxDraftsPerCell, 1, 500),
            MaxJobsPerStudentPerDay = Math.Clamp(MaxJobsPerStudentPerDay ?? defaults.MaxJobsPerStudentPerDay, 1, 50),
            JobTimeout = TimeSpan.FromSeconds(Math.Clamp(JobTimeoutSeconds ?? (int)defaults.JobTimeout.TotalSeconds, 30, 600)),
            ProviderCooldown = TimeSpan.FromMinutes(Math.Clamp(ProviderCooldownMinutes ?? (int)defaults.ProviderCooldown.TotalMinutes, 0, 240)),
        };
    }
}
