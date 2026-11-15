using Helix.Domain.Common;

namespace Helix.Domain.Entities;

/// <summary>
/// One coin movement for a dolphin. Earnings carry a unique source key (for
/// example "attendance:1234") so the same activity is never paid twice.
/// </summary>
public class DolphinCoinEntry : BaseEntity
{
    public long DolphinId { get; set; }

    public string SourceKey { get; set; } = string.Empty;

    public string SourceType { get; set; } = string.Empty;

    public int Amount { get; set; }

    public string? Detail { get; set; }

    public virtual StudentDolphin Dolphin { get; set; } = null!;
}
