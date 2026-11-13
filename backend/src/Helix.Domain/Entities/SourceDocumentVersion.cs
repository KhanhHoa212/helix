using Helix.Domain.Common;

namespace Helix.Domain.Entities;

public class SourceDocumentVersion : BaseEntity
{
    public long? MaterialId { get; set; }
    public long? BankId { get; set; }
    public int VersionNumber { get; set; } = 1;
    public string DocumentKey { get; set; } = "";
    public string StorageKey { get; set; } = "";
    public string Sha256 { get; set; } = "";
    public long ByteSize { get; set; }
    public string ExtractionWarningsJson { get; set; } = "[]";
    public string MediaType { get; set; } = "";
    public string Citation { get; set; } = "";
    public string UsageScope { get; set; } = "Restricted";
    public string ExtractionStatus { get; set; } = "Pending";
    public long CreatedBy { get; set; }
}
