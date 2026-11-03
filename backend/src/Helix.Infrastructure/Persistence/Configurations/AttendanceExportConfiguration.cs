using Helix.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Helix.Infrastructure.Persistence.Configurations;

public class AttendanceExportConfiguration : IEntityTypeConfiguration<AttendanceExport>
{
    public void Configure(EntityTypeBuilder<AttendanceExport> b)
    {
        b.ToTable("attendance_exports", t => {
            t.HasCheckConstraint("ck_attendance_exports_dates", "from_date <= to_date");
            t.HasCheckConstraint("ck_attendance_exports_status", "status IN ('Queued', 'Processing', 'Ready', 'Failed')");
        });
        b.HasKey(e => e.Id);
        b.Property(e => e.Id).HasColumnName("attendance_export_id").UseIdentityAlwaysColumn();
        b.Property(e => e.ClassId).HasColumnName("class_id");
        b.Property(e => e.RequestedBy).HasColumnName("requested_by");
        b.Property(e => e.StudentId).HasColumnName("student_id");
        b.Property(e => e.Search).HasColumnName("search").HasMaxLength(100);
        b.Property(e => e.FromDate).HasColumnName("from_date");
        b.Property(e => e.ToDate).HasColumnName("to_date");
        b.Property(e => e.Language).HasColumnName("language").HasMaxLength(2);
        b.Property(e => e.RequestKey).HasColumnName("request_key").HasMaxLength(64);
        b.Property(e => e.Status).HasColumnName("status").HasMaxLength(16);
        b.Property(e => e.ProcessingStartedAt).HasColumnName("processing_started_at");
        b.Property(e => e.StorageKey).HasColumnName("storage_key").HasMaxLength(1000);
        b.Property(e => e.FailureCode).HasColumnName("failure_code").HasMaxLength(40);
        b.Property(e => e.RowCount).HasColumnName("row_count");
        b.Property(e => e.ExpiresAt).HasColumnName("expires_at");
        b.Property(e => e.CreatedAt).HasColumnName("created_at").HasDefaultValueSql("CURRENT_TIMESTAMP");
        b.Property(e => e.UpdatedAt).HasColumnName("updated_at").IsConcurrencyToken().HasDefaultValueSql("CURRENT_TIMESTAMP");
        b.HasIndex(e => new { e.RequestedBy, e.RequestKey }).IsUnique();
        b.HasIndex(e => new { e.Status, e.CreatedAt });
        b.HasOne<Class>().WithMany().HasForeignKey(e => e.ClassId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne<User>().WithMany().HasForeignKey(e => e.RequestedBy).OnDelete(DeleteBehavior.Restrict);
        b.HasOne<User>().WithMany().HasForeignKey(e => e.StudentId).OnDelete(DeleteBehavior.Restrict);
    }
}
