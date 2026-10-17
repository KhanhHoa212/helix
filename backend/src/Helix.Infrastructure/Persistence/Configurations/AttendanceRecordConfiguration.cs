using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Helix.Infrastructure.Persistence.Configurations;

public class AttendanceRecordConfiguration : IEntityTypeConfiguration<AttendanceRecord>
{
    public void Configure(EntityTypeBuilder<AttendanceRecord> builder)
    {
        builder.ToTable("attendance_records", table =>
        {
            table.HasCheckConstraint("ck_attendance_records_status", "status IN ('present', 'late', 'absent', 'excused')");
        });

        builder.HasKey(a => a.Id);
        builder.Property(a => a.Id)
            .HasColumnName("attendance_id")
            .UseIdentityAlwaysColumn();

        builder.Property(a => a.SessionId).HasColumnName("session_id").IsRequired();
        builder.Property(a => a.StudentId).HasColumnName("student_id").IsRequired();
        builder.Property(a => a.Status)
            .HasColumnName("status")
            .IsRequired()
            .HasMaxLength(20)
            .HasDefaultValue(AttendanceStatus.Absent)
            .HasSentinel((AttendanceStatus)(-1))
            .HasConversion(
                v => v.ToString().ToLowerInvariant(),
                v => Enum.Parse<AttendanceStatus>(v, true));

        builder.Property(a => a.Note).HasColumnName("note").HasMaxLength(255);
        builder.Property(a => a.RecordedBy).HasColumnName("recorded_by");
        builder.Property(a => a.RecordedAt).HasColumnName("recorded_at");
        builder.Property(a => a.IsLocked).HasColumnName("is_locked").HasDefaultValue(false);
        builder.Property(a => a.UpdatedAt)
            .HasColumnName("updated_at")
            .HasDefaultValueSql("CURRENT_TIMESTAMP")
            // PostgreSQL's existing BEFORE UPDATE trigger owns the stored version.
            // RETURNING must refresh it before the handler returns the next token.
            .ValueGeneratedOnAddOrUpdate()
            .IsConcurrencyToken();

        builder.HasIndex(a => new { a.SessionId, a.StudentId })
            .IsUnique()
            .HasDatabaseName("uq_attendance_session_student");

        builder.HasIndex(a => new { a.StudentId, a.Status })
            .HasDatabaseName("idx_attendance_student");

        builder.HasOne(a => a.Session)
            .WithMany(s => s.AttendanceRecords)
            .HasForeignKey(a => a.SessionId)
            .OnDelete(DeleteBehavior.Cascade);

        builder.HasOne(a => a.Student)
            .WithMany(u => u.AttendanceRecords)
            .HasForeignKey(a => a.StudentId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne(a => a.Recorder)
            .WithMany()
            .HasForeignKey(a => a.RecordedBy)
            .OnDelete(DeleteBehavior.SetNull);
    }
}
