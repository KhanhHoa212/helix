namespace Helix.Infrastructure.Options;

/// <summary>Settings for archiving old <c>audit_logs</c> months to R2.</summary>
public sealed class AuditArchiveOptions
{
    public const string SectionName = "AuditArchive";

    /// <summary>Whether the archive worker runs (it also needs <c>BackgroundJobs:Enabled</c>).</summary>
    public bool Enabled { get; set; } = true;

    /// <summary>Rows stay in PostgreSQL this many days; values below 30 are raised to 30.</summary>
    public int HotDays { get; set; } = 90;
}
