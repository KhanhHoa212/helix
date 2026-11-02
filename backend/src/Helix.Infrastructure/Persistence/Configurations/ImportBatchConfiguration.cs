using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Helix.Infrastructure.Persistence.Configurations;

public class ImportBatchConfiguration : IEntityTypeConfiguration<ImportBatch>
{
    public void Configure(EntityTypeBuilder<ImportBatch> builder)
    {
        builder.ToTable("import_batches", table =>
        {
            table.HasCheckConstraint("ck_import_batches_status", "status IN ('pending', 'approved', 'rejected', 'cancelled')");
            table.HasCheckConstraint("ck_import_batches_total_records", "total_records BETWEEN 1 AND 500");
            table.HasCheckConstraint("ck_import_batches_review",
                "(status = 'pending' AND reviewed_by_id IS NULL AND reviewed_at IS NULL AND rejection_reason IS NULL) OR " +
                "(status = 'cancelled' AND reviewed_by_id IS NULL AND reviewed_at IS NULL AND rejection_reason IS NULL) OR " +
                "(status = 'approved' AND reviewed_by_id IS NOT NULL AND reviewed_at IS NOT NULL AND rejection_reason IS NULL) OR " +
                "(status = 'rejected' AND reviewed_by_id IS NOT NULL AND reviewed_at IS NOT NULL AND rejection_reason IS NOT NULL AND length(btrim(rejection_reason)) > 0)");
        });
        builder.HasKey(batch => batch.Id);
        builder.Property(batch => batch.Id).HasColumnName("import_batch_id").UseIdentityAlwaysColumn();
        builder.Property(batch => batch.SubmittedById).HasColumnName("submitted_by_id");
        builder.Property(batch => batch.ClassId).HasColumnName("class_id");
        builder.Property(batch => batch.ClientRequestId).HasColumnName("client_request_id");
        builder.Property(batch => batch.PayloadHash).HasColumnName("payload_hash").HasMaxLength(64).IsRequired();
        builder.Property(batch => batch.FileName).HasColumnName("file_name").HasMaxLength(255);
        builder.Property(batch => batch.Status).HasColumnName("status").HasMaxLength(20)
            .HasDefaultValue(ImportBatchStatus.Pending)
            .HasConversion(value => value.ToString().ToLowerInvariant(), value => Enum.Parse<ImportBatchStatus>(value, true));
        builder.Property(batch => batch.TotalRecords).HasColumnName("total_records");
        builder.Property(batch => batch.ReviewedById).HasColumnName("reviewed_by_id");
        builder.Property(batch => batch.ReviewedAt).HasColumnName("reviewed_at");
        builder.Property(batch => batch.RejectionReason).HasColumnName("rejection_reason").HasMaxLength(500);
        builder.Property(batch => batch.CreatedAt).HasColumnName("created_at").HasDefaultValueSql("CURRENT_TIMESTAMP");
        builder.Property(batch => batch.UpdatedAt).HasColumnName("updated_at").HasDefaultValueSql("CURRENT_TIMESTAMP").IsConcurrencyToken();
        builder.HasIndex(batch => new { batch.SubmittedById, batch.ClientRequestId }).IsUnique().HasDatabaseName("uq_import_batches_submitter_request");
        builder.HasIndex(batch => new { batch.SubmittedById, batch.CreatedAt, batch.Id }).HasDatabaseName("idx_import_batches_submitter_created");
        builder.HasIndex(batch => new { batch.Status, batch.CreatedAt, batch.Id }).HasDatabaseName("idx_import_batches_status_created");
        builder.HasIndex(batch => batch.ClassId).HasDatabaseName("idx_import_batches_class_id");
        builder.HasOne(batch => batch.SubmittedBy).WithMany().HasForeignKey(batch => batch.SubmittedById).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne(batch => batch.ReviewedBy).WithMany().HasForeignKey(batch => batch.ReviewedById).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne(batch => batch.Class).WithMany().HasForeignKey(batch => batch.ClassId).OnDelete(DeleteBehavior.Restrict);
    }
}
