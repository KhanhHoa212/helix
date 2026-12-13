using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Helix.Infrastructure.Persistence.Configurations;

public sealed class AuditLogArchiveConfiguration : IEntityTypeConfiguration<AuditLogArchive>
{
    public void Configure(EntityTypeBuilder<AuditLogArchive> builder)
    {
        builder.ToTable("audit_log_archives", table =>
            table.HasCheckConstraint("ck_audit_log_archives_status",
                "status IN ('exporting','deleting','completed','failed')"));

        builder.HasKey(e => e.Id);
        builder.Property(e => e.Id).HasColumnName("audit_log_archive_id").UseIdentityAlwaysColumn();
        builder.Property(e => e.Period).HasColumnName("period").IsRequired().HasMaxLength(7);
        builder.Property(e => e.PeriodStart).HasColumnName("period_start").IsRequired();
        builder.Property(e => e.PeriodEnd).HasColumnName("period_end").IsRequired();
        builder.Property(e => e.StorageKey).HasColumnName("storage_key").IsRequired().HasMaxLength(500);
        builder.Property(e => e.Status)
            .HasColumnName("status")
            .IsRequired()
            .HasMaxLength(20)
            .HasConversion(
                v => AssistantEnumText.ToSnakeCase(v.ToString()),
                v => Enum.Parse<AuditLogArchiveStatus>(AssistantEnumText.ToPascalCase(v), true));
        builder.Property(e => e.RowCount).HasColumnName("row_count");
        builder.Property(e => e.LastAuditLogId).HasColumnName("last_audit_log_id");
        builder.Property(e => e.ByteSize).HasColumnName("byte_size");
        builder.Property(e => e.Sha256).HasColumnName("sha256").HasColumnType("character(64)");
        builder.Property(e => e.Attempts).HasColumnName("attempts").IsRequired().HasDefaultValue(0);
        builder.Property(e => e.FailureCode).HasColumnName("failure_code").HasMaxLength(40);
        builder.Property(e => e.CreatedAt).HasColumnName("created_at").HasDefaultValueSql("CURRENT_TIMESTAMP");
        builder.Property(e => e.UpdatedAt).HasColumnName("updated_at").IsConcurrencyToken().HasDefaultValueSql("CURRENT_TIMESTAMP");
        builder.Property(e => e.CompletedAt).HasColumnName("completed_at");

        builder.HasIndex(e => e.Period).IsUnique().HasDatabaseName("uq_audit_log_archives_period");
    }
}
