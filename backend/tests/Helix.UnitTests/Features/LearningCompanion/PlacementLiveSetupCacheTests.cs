using Helix.Application.Features.AdaptivePlacement;
using Helix.UnitTests.Features.SelfStudy;
using Moq;

namespace Helix.UnitTests.Features.LearningCompanion;

/// <summary>The shared placement setup, read once a minute instead of on every availability read (plan, slice 4.1b).</summary>
public class PlacementLiveSetupCacheTests
{
    private sealed class Clock(DateTimeOffset now) : TimeProvider
    {
        public DateTimeOffset Now { get; set; } = now;
        public override DateTimeOffset GetUtcNow() => Now;
    }

    [Fact]
    public async Task GetAsync_WithinTheMinute_ReadsTheDatabaseOnce_ThenAgainAfterIt()
    {
        var world = new SelfStudyFixture();
        world.PlacementTablesExist();
        var clock = new Clock(SelfStudyFixture.Now);
        var cache = new PlacementLiveSetupCache(clock);

        await cache.GetAsync(world.Context.Object, CancellationToken.None);
        clock.Now += TimeSpan.FromSeconds(59);
        await cache.GetAsync(world.Context.Object, CancellationToken.None);
        world.Context.Verify(c => c.CatalogBanks, Times.Once);

        clock.Now += TimeSpan.FromSeconds(2);
        await cache.GetAsync(world.Context.Object, CancellationToken.None);
        world.Context.Verify(c => c.CatalogBanks, Times.Exactly(2));
    }

    [Fact]
    public async Task Invalidate_MakesTheNextReadGoToTheDatabase()
    {
        var world = new SelfStudyFixture();
        world.PlacementTablesExist();
        var cache = new PlacementLiveSetupCache(new Clock(SelfStudyFixture.Now));

        await cache.GetAsync(world.Context.Object, CancellationToken.None);
        cache.Invalidate();
        await cache.GetAsync(world.Context.Object, CancellationToken.None);

        world.Context.Verify(c => c.CatalogBanks, Times.Exactly(2));
    }
}
