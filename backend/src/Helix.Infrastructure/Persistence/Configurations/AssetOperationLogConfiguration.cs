using Helix.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Helix.Infrastructure.Persistence.Configurations;

public class AssetOperationLogConfiguration : IEntityTypeConfiguration<AssetOperationLog>
{
    public void Configure(EntityTypeBuilder<AssetOperationLog> builder)
    {
        builder.ToTable("asset_operation_logs");

        builder.HasKey(l => l.Id);

        builder.Property(l => l.Id).HasColumnName("id");
        builder.Property(l => l.OperationType).HasColumnName("operation_type").HasMaxLength(50).IsRequired();
        builder.Property(l => l.TargetKey).HasColumnName("target_key").HasMaxLength(500).IsRequired();
        builder.Property(l => l.SourceKey).HasColumnName("source_key").HasMaxLength(500);
        builder.Property(l => l.EntityId).HasColumnName("entity_id");
        builder.Property(l => l.EntityType).HasColumnName("entity_type").HasMaxLength(50).IsRequired();
        builder.Property(l => l.Status).HasColumnName("status").HasMaxLength(50).HasDefaultValue("pending");
        builder.Property(l => l.RetryCount).HasColumnName("retry_count").HasDefaultValue(0);
        builder.Property(l => l.ErrorMessage).HasColumnName("error_message").HasColumnType("text");
        builder.Property(l => l.CreatedAt).HasColumnName("created_at").HasColumnType("timestamp with time zone");
        builder.Property(l => l.UpdatedAt).HasColumnName("updated_at").HasColumnType("timestamp with time zone");

        builder.HasIndex(l => new { l.Status, l.CreatedAt }).HasDatabaseName("idx_asset_operation_logs_status");
    }
}
