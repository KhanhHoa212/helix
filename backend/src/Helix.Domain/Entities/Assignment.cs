using Helix.Domain.Common;
using Helix.Domain.Enums;

namespace Helix.Domain.Entities;

public class Assignment : BaseAuditableEntity
{
    public string Title { get; set; } = string.Empty;

    public string? Description { get; set; }

    public DateTime? DueDate { get; set; }

    public decimal? MaxScore { get; set; }

    public AssignmentStatus Status { get; set; } = AssignmentStatus.Draft;

    public Guid ClassId { get; set; }

    // Navigation properties
    public virtual Class Class { get; set; } = null!;

    public virtual ICollection<Submission> Submissions { get; set; } = new List<Submission>();
}
