using Helix.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Helix.Infrastructure.Persistence.Configurations;

public sealed class PlacementItemPresentationConfiguration : IEntityTypeConfiguration<PlacementItemPresentation>
{
    public void Configure(EntityTypeBuilder<PlacementItemPresentation> builder)
    {
        CatalogMapping.Base(builder, "placement_item_presentations");
        builder.Property(x => x.AbilitySnapshotJson).HasColumnType("jsonb");
        builder.HasOne<DeliveryItem>().WithMany().HasForeignKey(x => x.DeliveryItemId).OnDelete(DeleteBehavior.Restrict);
        builder.HasIndex(x => x.DeliveryItemId).IsUnique();
        CatalogMapping.Columns(builder);
    }
}

public sealed class PlacementResultFeedbackConfiguration : IEntityTypeConfiguration<PlacementResultFeedback>
{
    public void Configure(EntityTypeBuilder<PlacementResultFeedback> builder)
    {
        CatalogMapping.Base(builder, "placement_result_feedback");
        builder.Property(x => x.Language).HasMaxLength(2);
        builder.Property(x => x.Status).HasMaxLength(20);
        builder.Property(x => x.Model).HasMaxLength(100);
        builder.Property(x => x.PromptVersion).HasMaxLength(100);
        builder.Property(x => x.EvidenceFingerprint).HasMaxLength(64);
        builder.Property(x => x.ErrorCode).HasMaxLength(120);
        builder.Property(x => x.SummaryJson).HasColumnType("jsonb");
        builder.HasOne<ResultEstimate>().WithMany().HasForeignKey(x => x.ResultEstimateId).OnDelete(DeleteBehavior.Restrict);
        builder.HasIndex(x => new { x.ResultEstimateId, x.Language, x.PromptVersion }).IsUnique();
        builder.ToTable(t => {
            t.HasCheckConstraint("ck_placement_feedback_language", "language IN ('en','vi')");
            t.HasCheckConstraint("ck_placement_feedback_status", "status IN ('Pending','Generating','Completed','Failed')");
        });
        CatalogMapping.Columns(builder);
    }
}
