using Helix.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Helix.Infrastructure.Persistence.Configurations;

public sealed class ContentQualityCheckConfiguration : IEntityTypeConfiguration<ContentQualityCheck>
{
    public void Configure(EntityTypeBuilder<ContentQualityCheck> b)
    {
        CatalogMapping.Base(b, "content_quality_checks");
        b.Property(x => x.ContentFingerprint).HasMaxLength(64);
        b.Property(x => x.SourceFingerprint).HasMaxLength(64);
        b.Property(x => x.PolicyVersion).HasMaxLength(60);
        b.Property(x => x.Model).HasMaxLength(120);
        b.Property(x => x.PromptVersion).HasMaxLength(60);
        b.Property(x => x.ExecutionStatus).HasMaxLength(30);
        b.Property(x => x.ErrorCode).HasMaxLength(120);
        b.Property(x => x.FindingsJson).HasColumnType("jsonb");
        b.HasOne<QuestionContentVersion>().WithMany().HasForeignKey(x => x.QuestionVersionId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne<QuestionSetVersion>().WithMany().HasForeignKey(x => x.SetVersionId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne<User>().WithMany().HasForeignKey(x => x.RequestedBy).OnDelete(DeleteBehavior.Restrict);
        b.HasIndex(x => new { x.QuestionVersionId, x.ContentFingerprint });
        b.HasIndex(x => new { x.SetVersionId, x.ContentFingerprint });
        b.ToTable(t =>
        {
            t.HasCheckConstraint("ck_quality_target", "(question_version_id IS NOT NULL)::int + (set_version_id IS NOT NULL)::int = 1");
            t.HasCheckConstraint("ck_quality_execution", "execution_status IN ('Pending','Running','Succeeded','Failed')");
        });
        CatalogMapping.Columns(b);
    }
}

public sealed class ContentJobSourceConfiguration : IEntityTypeConfiguration<ContentJobSource>
{
    public void Configure(EntityTypeBuilder<ContentJobSource> b)
    {
        CatalogMapping.Base(b, "content_job_sources");
        b.HasOne<ContentJob>().WithMany().HasForeignKey(x => x.ContentJobId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne<SourceDocumentVersion>().WithMany().HasForeignKey(x => x.DocumentVersionId).OnDelete(DeleteBehavior.Restrict);
        b.HasIndex(x => new { x.ContentJobId, x.DocumentVersionId }).IsUnique();
        b.ToTable(t => t.HasCheckConstraint("ck_job_source_order", "display_order >= 0"));
        CatalogMapping.Columns(b);
    }
}

public sealed class ContentSourceReferenceConfiguration : IEntityTypeConfiguration<ContentSourceReference>
{
    public void Configure(EntityTypeBuilder<ContentSourceReference> b)
    {
        CatalogMapping.Base(b, "content_source_references");
        b.HasOne<QuestionContentVersion>().WithMany().HasForeignKey(x => x.QuestionVersionId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne<ContentStimulusVersion>().WithMany().HasForeignKey(x => x.StimulusVersionId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne<SourceSegment>().WithMany().HasForeignKey(x => x.SourceSegmentId).OnDelete(DeleteBehavior.Restrict);
        b.ToTable(t => t.HasCheckConstraint("ck_source_reference_target", "(question_version_id IS NOT NULL)::int + (stimulus_version_id IS NOT NULL)::int = 1"));
        CatalogMapping.Columns(b);
    }
}
