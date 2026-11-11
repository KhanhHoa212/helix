using Helix.Domain.Common;

namespace Helix.Domain.Entities;

public class SourceSegment : BaseEntity
{
    public long DocumentVersionId { get; set; }
    public int? PageNumber { get; set; }
    public string LocatorJson { get; set; } = "{}";
    public string ExtractedText { get; set; } = "";
    public string ExtractionMethod { get; set; } = "";
    public string WarningsJson { get; set; } = "[]";
}
