using Helix.Infrastructure.Persistence;
using Helix.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Helix.Domain.Common;

namespace Helix.UnitTests.Features.Exercises;

public class PersistenceTimestampTests
{
    [Theory]
    [InlineData(typeof(Assignment))]
    [InlineData(typeof(Submission))]
    public async Task SaveChanges_VersionOnlyTouch_ProducesWritableUpdateWithoutReplacingOriginalVersion(Type entityType)
    {
        var version = new DateTimeOffset(2026, 9, 30, 10, 0, 0, TimeSpan.Zero);
        BaseEntity entity = entityType == typeof(Assignment) ? new Assignment { Id = 1 } : new Submission { Id = 1 };
        entity.UpdatedAt = version;
        var interceptor = new InspectSaveInterceptor(context =>
        {
            var entry = context.Entry(entity);
            Assert.Equal(version, entry.Property(nameof(BaseEntity.UpdatedAt)).OriginalValue);
            Assert.Contains(entry.Properties, property => property.IsModified &&
                property.Metadata.GetAfterSaveBehavior() == PropertySaveBehavior.Save);
        });
        await using var context = new ApplicationDbContext(new DbContextOptionsBuilder<ApplicationDbContext>()
            .UseNpgsql("Host=localhost;Database=unused_model_only")
            .AddInterceptors(interceptor).Options);
        context.Attach(entity);

        entity.UpdatedAt = version.AddSeconds(1);
        await context.SaveChangesAsync();

        Assert.True(interceptor.Called);
    }

    private sealed class InspectSaveInterceptor(Action<DbContext> inspect) : SaveChangesInterceptor
    {
        public bool Called { get; private set; }

        public override ValueTask<InterceptionResult<int>> SavingChangesAsync(DbContextEventData eventData,
            InterceptionResult<int> result, CancellationToken cancellationToken = default)
        {
            Called = true;
            inspect(eventData.Context!);
            // Inspect EF's pending write without opening a database connection.
            return ValueTask.FromResult(InterceptionResult<int>.SuppressWithResult(0));
        }
    }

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
