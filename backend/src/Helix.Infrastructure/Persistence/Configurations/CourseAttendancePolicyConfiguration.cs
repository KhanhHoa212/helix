using Helix.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Helix.Infrastructure.Persistence.Configurations;

public sealed class CourseAttendancePolicyConfiguration : IEntityTypeConfiguration<CourseAttendancePolicy>
{
    public void Configure(EntityTypeBuilder<CourseAttendancePolicy> builder)
    {
        builder.ToTable("course_attendance_policies", table =>
            table.HasCheckConstraint("ck_course_attendance_max_absences", "max_absences IS NULL OR max_absences >= 0"));
        builder.HasKey(policy => policy.CourseId).HasName("pk_course_attendance_policies");
        builder.Property(policy => policy.CourseId).HasColumnName("course_id").ValueGeneratedNever();
        builder.Property(policy => policy.MaxAbsences).HasColumnName("max_absences");
        builder.Property(policy => policy.UpdatedBy).HasColumnName("updated_by");
        builder.Property(policy => policy.UpdatedAt).HasColumnName("updated_at").IsConcurrencyToken();
        builder.HasOne(policy => policy.Course).WithMany().HasForeignKey(policy => policy.CourseId)
            .OnDelete(DeleteBehavior.Cascade);
        builder.HasOne(policy => policy.Updater).WithMany().HasForeignKey(policy => policy.UpdatedBy)
            .OnDelete(DeleteBehavior.Restrict);
    }
}
