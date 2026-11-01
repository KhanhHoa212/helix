namespace Helix.Domain.Entities;
// Short-lived export capture, not a historical business ledger. Files stay private in object storage.
public class MonitoringReport
{
    public Guid Id { get; set; }
    public long ActorId { get; set; }
    public string Audience { get; set; } = "Coordinator";
    public string View { get; set; } = "";
    public string ScopeJson { get; set; } = "{}";
    public string RulesVersion { get; set; } = "monitoring-v2";
    public string Language { get; set; } = "en";
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset ExpiresAt { get; set; }
    public string Status { get; set; } = "Creating";
    public string DatasetKey { get; set; } = "";
    public string WorkbookKey { get; set; } = "";
    public string CsvKey { get; set; } = "";
}
