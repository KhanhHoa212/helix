using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Helix.Infrastructure.Persistence.Configurations;

public class CourseConfiguration : IEntityTypeConfiguration<Course>
{
    public void Configure(EntityTypeBuilder<Course> builder)
    {
        builder.ToTable("courses", table =>
        {
            table.HasCheckConstraint("ck_courses_level", "level IN ('beginner', 'elementary', 'intermediate')");
            table.HasCheckConstraint("ck_courses_status", "status IN ('active', 'archived')");
        });

        builder.HasKey(c => c.Id);
        builder.Property(c => c.Id)
            .HasColumnName("course_id")
            .UseIdentityAlwaysColumn();

        builder.Property(c => c.ProgramId).HasColumnName("program_id").IsRequired();
        builder.Property(c => c.Name).HasColumnName("name").IsRequired().HasMaxLength(200);
        builder.Property(c => c.Level)
            .HasColumnName("level")
            .IsRequired()
            .HasMaxLength(20)
            .HasConversion(
                v => v.ToString().ToLowerInvariant(),
                v => Enum.Parse<CourseLevel>(v, true));

        builder.Property(c => c.Goal).HasColumnName("goal").HasMaxLength(500);
        builder.Property(c => c.Description).HasColumnName("description");
        builder.Property(c => c.Status)
            .HasColumnName("status")
            .IsRequired()
            .HasMaxLength(20)
            .HasDefaultValue(CourseStatus.Active)
            .HasConversion(
                v => v.ToString().ToLowerInvariant(),
                v => Enum.Parse<CourseStatus>(v, true));

        builder.Property(c => c.CreatedAt).HasColumnName("created_at").HasDefaultValueSql("CURRENT_TIMESTAMP");
        builder.Property(c => c.UpdatedAt).HasColumnName("updated_at").HasDefaultValueSql("CURRENT_TIMESTAMP");

        builder.HasIndex(c => c.ProgramId).HasDatabaseName("idx_courses_program");

        builder.HasOne(c => c.Program)
            .WithMany(p => p.Courses)
            .HasForeignKey(c => c.ProgramId)
            .OnDelete(DeleteBehavior.Restrict);
    }
}
