using Helix.Application.Contracts.Services;
using Helix.Domain.Entities;
using Helix.Infrastructure.Services.AiUsage;
using Moq;

namespace Helix.UnitTests.Services.AiUsage;

internal sealed class AiUsageTestKit
{
    public static readonly DateTime FixedNow = new(2026, 12, 4, 20, 30, 0, DateTimeKind.Utc);

    public AiUsageQueue Queue { get; } = new();
    public AiUsageTracker Tracker { get; }

    public AiUsageTestKit(string? userId = null)
    {
        var user = new Mock<ICurrentUserService>();
        user.SetupGet(u => u.UserId).Returns(userId);
        var clock = new Mock<IDateTimeService>();
        clock.SetupGet(c => c.UtcNow).Returns(FixedNow);
        Tracker = new AiUsageTracker(Queue, user.Object, clock.Object);
    }

    public List<AiUsageEvent> Drain()
    {
        var events = new List<AiUsageEvent>();
        while (Queue.Reader.TryRead(out var e)) events.Add(e);
        return events;
    }

    public AiUsageEvent Single()
    {
        var events = Drain();
        Assert.Single(events);
        return events[0];
    }
}
