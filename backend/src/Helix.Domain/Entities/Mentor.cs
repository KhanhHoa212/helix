using Helix.Domain.Common;

namespace Helix.Domain.Entities;

public class Mentor : BaseAuditableEntity
{
    public string MentorCode { get; set; } = string.Empty;

    public string FirstName { get; set; } = string.Empty;

    public string LastName { get; set; } = string.Empty;

    public string Email { get; set; } = string.Empty;

    public string? PhoneNumber { get; set; }

    public string? Specialization { get; set; }

    public Guid? UserId { get; set; }

    // Navigation properties
    public virtual ICollection<Class> Classes { get; set; } = new List<Class>();
}
