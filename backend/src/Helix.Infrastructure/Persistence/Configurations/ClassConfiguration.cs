using System.Text.Json;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Helix.Infrastructure.Persistence.Configurations;

public class ClassConfiguration : IEntityTypeConfiguration<Class>
{
    public void Configure(EntityTypeBuilder<Class> builder)
    {
        builder.ToTable("classes", table =>
        {
            table.HasCheckConstraint("ck_classes_capacity", "capacity >= 0");
            table.HasCheckConstraint("ck_classes_status", "status IN ('upcoming', 'in_progress', 'completed', 'archived')");
            table.HasCheckConstraint("ck_classes_date_range", "end_date IS NULL OR start_date IS NULL OR end_date >= start_date");
        });

        builder.HasKey(c => c.Id);
        builder.Property(c => c.Id)
            .HasColumnName("class_id")
            .UseIdentityAlwaysColumn();

        builder.Property(c => c.CourseId).HasColumnName("course_id").IsRequired();
        builder.Property(c => c.Name).HasColumnName("name").IsRequired().HasMaxLength(200);
        builder.Property(c => c.MentorId).HasColumnName("mentor_id");
        builder.Property(c => c.Capacity).HasColumnName("capacity").HasDefaultValue((short)30);
        builder.Property(c => c.Status)
            .HasColumnName("status")
            .IsRequired()
            .HasMaxLength(20)
            .HasDefaultValue(ClassStatus.Upcoming)
            .HasConversion(
                v => ConvertToSnakeCase(v.ToString()),
                v => Enum.Parse<ClassStatus>(ConvertToPascalCase(v), true));

        builder.Property(c => c.StartDate).HasColumnName("start_date");
        builder.Property(c => c.EndDate).HasColumnName("end_date");
        builder.Property(c => c.SchedulePattern).HasColumnName("schedule_pattern").HasMaxLength(255);
        builder.Property(c => c.ScheduleSlots)
            .HasColumnName("schedule_slots")
            .HasColumnType("text")
            .HasConversion(
                v => v == null ? null : JsonSerializer.Serialize(v, (JsonSerializerOptions?)null),
                v => string.IsNullOrWhiteSpace(v) ? null : JsonSerializer.Deserialize<List<ClassScheduleSlot>>(v, (JsonSerializerOptions?)null));
        builder.Property(c => c.CreatedAt).HasColumnName("created_at").HasDefaultValueSql("CURRENT_TIMESTAMP");
        builder.Property(c => c.UpdatedAt).HasColumnName("updated_at").HasDefaultValueSql("CURRENT_TIMESTAMP");

        builder.HasIndex(c => c.CourseId).HasDatabaseName("idx_classes_course");
        builder.HasIndex(c => c.MentorId).HasDatabaseName("idx_classes_mentor");
        builder.HasIndex(c => c.Status).HasDatabaseName("idx_classes_status");

        builder.HasOne(c => c.Course)
            .WithMany(co => co.Classes)
            .HasForeignKey(c => c.CourseId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne(c => c.Mentor)
            .WithMany()
            .HasForeignKey(c => c.MentorId)
            .OnDelete(DeleteBehavior.SetNull);
    }

    private static string ConvertToSnakeCase(string value)
    {
        return string.Concat(value.Select((c, i) =>
            i > 0 && char.IsUpper(c) ? "_" + char.ToLowerInvariant(c) : char.ToLowerInvariant(c).ToString()));
    }

    private static string ConvertToPascalCase(string value)
    {
        return string.Concat(value.Split('_').Select(s =>
            char.ToUpperInvariant(s[0]) + s[1..]));
    }
}
