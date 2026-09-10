namespace Helix.Domain.Common;

public interface IHasUpdatedAt
{
    DateTimeOffset UpdatedAt { get; set; }
}
