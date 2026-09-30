using Helix.Infrastructure.Persistence;
using Helix.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata;

namespace Helix.UnitTests.Features.Exercises;

public class PersistenceTimestampTests
{
    [Theory]
    [InlineData(typeof(Assignment))]
    [InlineData(typeof(Submission))]
    public void UpdatedAt_TriggerOwnedVersion_IsReadBackAfterUpdate(Type entityType)
    {
        using var context = new ApplicationDbContext(new DbContextOptionsBuilder<ApplicationDbContext>()
            .UseNpgsql("Host=localhost;Database=unused_model_only").Options);
        var property = context.Model.FindEntityType(entityType)!.FindProperty("UpdatedAt")!;
        Assert.True(property.IsConcurrencyToken);
        Assert.Equal(ValueGenerated.OnAddOrUpdate, property.ValueGenerated);
        Assert.Equal(PropertySaveBehavior.Ignore, property.GetAfterSaveBehavior());
        // Generated-value readback is runtime metadata; the existing trigger and
        // column default already provide it, so no database DDL is needed.
        Assert.False(context.Database.HasPendingModelChanges());
    }

    [Theory]
    [InlineData(0)] [InlineData(1)] [InlineData(9)]
    public void Version_SubMicrosecondTicks_AreNormalizedAndIdempotent(int ticks)
    {
        var baseline = new DateTimeOffset(2026, 9, 30, 10, 0, 0, TimeSpan.FromHours(7));
        var value = baseline.AddTicks(ticks);
        var actual = PersistenceTimestamp.ToDatabasePrecision(value);
        Assert.Equal(baseline.ToUniversalTime(), actual);
        Assert.Equal(0, actual.Ticks % 10);
        Assert.Equal(actual, PersistenceTimestamp.ToDatabasePrecision(actual));
    }
}
