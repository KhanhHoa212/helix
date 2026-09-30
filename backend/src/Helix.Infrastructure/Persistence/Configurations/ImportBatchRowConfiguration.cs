using Helix.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Helix.Infrastructure.Persistence.Configurations;

public class ImportBatchRowConfiguration : IEntityTypeConfiguration<ImportBatchRow>
{
    public void Configure(EntityTypeBuilder<ImportBatchRow> builder)
    {
        builder.ToTable("import_batch_rows", table =>
        {
            table.HasCheckConstraint("ck_import_batch_rows_source_row", "source_row_number BETWEEN 2 AND 1048576");
            table.HasCheckConstraint("ck_import_batch_rows_pending_email", "pending_email IS NULL OR pending_email = email");
            table.HasCheckConstraint("ck_import_batch_rows_normalized_email", "email = lower(btrim(email)) AND length(email) > 0");
        });
        builder.HasKey(row => row.Id);
        builder.Property(row => row.Id).HasColumnName("import_batch_row_id").UseIdentityAlwaysColumn();
        builder.Property(row => row.ImportBatchId).HasColumnName("import_batch_id");
        builder.Property(row => row.SourceRowNumber).HasColumnName("source_row_number");
        builder.Property(row => row.FullName).HasColumnName("full_name").HasMaxLength(150).IsRequired();
        builder.Property(row => row.Email).HasColumnName("email").HasMaxLength(150).IsRequired();
        builder.Property(row => row.Phone).HasColumnName("phone").HasMaxLength(20);
        builder.Property(row => row.PendingEmail).HasColumnName("pending_email").HasMaxLength(150);
        builder.Property(row => row.CreatedUserId).HasColumnName("created_user_id");
        builder.Property(row => row.CreatedAt).HasColumnName("created_at").HasDefaultValueSql("CURRENT_TIMESTAMP");
        builder.Property(row => row.UpdatedAt).HasColumnName("updated_at").HasDefaultValueSql("CURRENT_TIMESTAMP");
        builder.HasIndex(row => new { row.ImportBatchId, row.Email }).IsUnique().HasDatabaseName("uq_import_batch_rows_batch_email");
        builder.HasIndex(row => new { row.ImportBatchId, row.SourceRowNumber }).IsUnique().HasDatabaseName("uq_import_batch_rows_batch_source_row");
        builder.HasIndex(row => row.PendingEmail).IsUnique().HasFilter("pending_email IS NOT NULL").HasDatabaseName("uq_import_batch_rows_pending_email");
        builder.HasIndex(row => row.CreatedUserId).IsUnique().HasFilter("created_user_id IS NOT NULL").HasDatabaseName("uq_import_batch_rows_created_user");
        builder.HasOne(row => row.ImportBatch).WithMany(batch => batch.Rows).HasForeignKey(row => row.ImportBatchId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne(row => row.CreatedUser).WithMany().HasForeignKey(row => row.CreatedUserId).OnDelete(DeleteBehavior.Restrict);
    }
}
