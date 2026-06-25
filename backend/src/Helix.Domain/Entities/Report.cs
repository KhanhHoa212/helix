using Helix.Domain.Common;

namespace Helix.Domain.Entities;

public class Report : BaseAuditableEntity
{
    public string Title { get; set; } = string.Empty;

    public string? Description { get; set; }

    public string ReportType { get; set; } = string.Empty;

    public string? Content { get; set; }

    public DateTime GeneratedAt { get; set; } = DateTime.UtcNow;

    public Guid? ClassId { get; set; }

    public Guid? ProgramId { get; set; }

    // Navigation properties
    public virtual Class? Class { get; set; }

    public virtual Program? Program { get; set; }
}
