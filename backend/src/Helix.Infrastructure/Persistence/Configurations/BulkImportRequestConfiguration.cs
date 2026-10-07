using Helix.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Helix.Infrastructure.Persistence.Configurations;

public class BulkImportRequestConfiguration : IEntityTypeConfiguration<BulkImportRequest>
{
    public void Configure(EntityTypeBuilder<BulkImportRequest> builder)
    {
        builder.ToTable("bulk_import_requests");
        builder.HasKey(request => request.Id);
        builder.Property(request => request.Id).HasColumnName("bulk_import_request_id").UseIdentityAlwaysColumn();
        builder.Property(request => request.SubmittedById).HasColumnName("submitted_by_id");
        builder.Property(request => request.ClientRequestId).HasColumnName("client_request_id");
        builder.Property(request => request.PayloadHash).HasColumnName("payload_hash").HasMaxLength(64).IsRequired();
        builder.Property(request => request.FileName).HasColumnName("file_name").HasMaxLength(255);
        builder.Property(request => request.CreatedCount).HasColumnName("created_count");
        builder.Property(request => request.CreatedUsersJson).HasColumnName("created_users_json").HasColumnType("jsonb").IsRequired();
        builder.Property(request => request.CreatedAt).HasColumnName("created_at").HasDefaultValueSql("CURRENT_TIMESTAMP");
        builder.Property(request => request.UpdatedAt).HasColumnName("updated_at").HasDefaultValueSql("CURRENT_TIMESTAMP");
        builder.HasIndex(request => new { request.SubmittedById, request.ClientRequestId }).IsUnique().HasDatabaseName("uq_bulk_import_requests_submitter_request");
        builder.HasOne(request => request.SubmittedBy).WithMany().HasForeignKey(request => request.SubmittedById).OnDelete(DeleteBehavior.Restrict);
    }
}
