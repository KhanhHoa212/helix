using System.Text.Json;
using Helix.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.ChangeTracking;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Helix.Infrastructure.Persistence.Configurations;

public class TimetableConfigurationConfiguration : IEntityTypeConfiguration<TimetableConfiguration>
{
    public void Configure(EntityTypeBuilder<TimetableConfiguration> builder)
    {
        builder.ToTable("timetable_configuration", table =>
            table.HasCheckConstraint("ck_timetable_configuration_singleton", "id = 1"));
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).HasColumnName("id").ValueGeneratedNever();
        builder.Property(x => x.Version).HasColumnName("version").IsConcurrencyToken();
        builder.Property(x => x.Slots).HasColumnName("slots").HasColumnType("text")
            .HasConversion(x => JsonSerializer.Serialize(x, (JsonSerializerOptions?)null),
                x => JsonSerializer.Deserialize<List<TimetableSlot>>(x, (JsonSerializerOptions?)null)!);
        builder.Property(x => x.Slots).Metadata.SetValueComparer(new ValueComparer<List<TimetableSlot>>(
            (left, right) => left != null && right != null && left.SequenceEqual(right),
            items => items.Aggregate(0, (hash, slot) => HashCode.Combine(hash, slot.GetHashCode())),
            items => items.ToList()));
    }
}
