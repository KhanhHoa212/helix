using Helix.Domain.Common;

namespace Helix.Domain.Entities;

public class ContentJob : BaseEntity
{
    public string Kind { get; set; } = "Manual";
    public long RequestedBy { get; set; }
    public long? BankId { get; set; }
    public long? SourceDocumentVersionId { get; set; }
    public string Status { get; set; } = "Queued";
    public string ParametersJson { get; set; } = "{}";
    public string ResultManifestJson { get; set; } = "{}";
    public string? IdempotencyKey { get; set; }
    public string? ErrorCode { get; set; }
    public DateTimeOffset? LeaseUntil { get; set; }
    public DateTimeOffset? FinishedAt { get; set; }
}
