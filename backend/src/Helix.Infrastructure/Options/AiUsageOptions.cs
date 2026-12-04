namespace Helix.Infrastructure.Options;

/// <summary>Settings for the content-free AI usage log (<c>ai_usage_events</c>).</summary>
public sealed class AiUsageOptions
{
    public const string SectionName = "AiUsage";

    /// <summary>Usage rows older than this many days are deleted once a day.</summary>
    public int RetentionDays { get; set; } = 400;

    /// <summary>
    /// Whether this host purges expired rows. Set from <c>BackgroundJobs:Enabled</c> so a developer laptop on the
    /// shared database never purges with its own local retention setting.
    /// </summary>
    public bool PurgeEnabled { get; set; } = true;
}
