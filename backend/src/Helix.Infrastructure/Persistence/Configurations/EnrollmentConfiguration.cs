using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Helix.Infrastructure.Persistence.Configurations;

public class EnrollmentConfiguration : IEntityTypeConfiguration<Enrollment>
{
    public void Configure(EntityTypeBuilder<Enrollment> builder)
    {
        builder.ToTable("enrollments", table =>
        {
            table.HasCheckConstraint("ck_enrollments_status", "status IN ('active', 'transferred', 'dropped')");
        });

        builder.HasKey(e => e.Id);
        builder.Property(e => e.Id)
            .HasColumnName("enrollment_id")
            .UseIdentityAlwaysColumn();

        builder.Property(e => e.StudentId).HasColumnName("student_id").IsRequired();
        builder.Property(e => e.ClassId).HasColumnName("class_id").IsRequired();
        builder.Property(e => e.Status)
            .HasColumnName("status")
            .IsRequired()
            .HasMaxLength(20)
            .HasDefaultValue(EnrollmentStatus.Active)
            .HasConversion(
                v => v.ToString().ToLowerInvariant(),
                v => Enum.Parse<EnrollmentStatus>(v, true));

        builder.Property(e => e.EnrolledAt).HasColumnName("enrolled_at").HasDefaultValueSql("CURRENT_TIMESTAMP");
        builder.Property(e => e.UnenrolledAt).HasColumnName("unenrolled_at");
        builder.Property(e => e.TransferredToClassId).HasColumnName("transferred_to_class_id");

        builder.HasIndex(e => e.StudentId).HasDatabaseName("idx_enroll_student");
        builder.HasIndex(e => new { e.ClassId, e.Status }).HasDatabaseName("idx_enroll_class_status");
        builder.HasIndex(e => new { e.StudentId, e.ClassId })
            .IsUnique()
            .HasFilter("status = 'active'")
            .HasDatabaseName("uq_enrollments_student_class_active");

        builder.HasOne(e => e.Student)
            .WithMany(u => u.Enrollments)
            .HasForeignKey(e => e.StudentId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne(e => e.Class)
            .WithMany(c => c.Enrollments)
            .HasForeignKey(e => e.ClassId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne(e => e.TransferredToClass)
            .WithMany()
            .HasForeignKey(e => e.TransferredToClassId)
            .OnDelete(DeleteBehavior.SetNull);
    }
}
