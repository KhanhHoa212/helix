using Helix.Application.Contracts.Services;

namespace Helix.UnitTests.Common;

internal sealed class FrozenClock : IDateTimeService
{
    public DateTime UtcNow { get; set; } = new(2026, 9, 17, 0, 0, 0, DateTimeKind.Utc);
}
