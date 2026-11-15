using Helix.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Helix.Infrastructure.Persistence.Configurations;

public sealed class QuestionSetVersionConfiguration : IEntityTypeConfiguration<QuestionSetVersion>
{
    public void Configure(EntityTypeBuilder<QuestionSetVersion> b)
    {
        CatalogMapping.Base(b, "question_set_versions");
        b.Property(x => x.SetKey).HasMaxLength(120);
        b.Property(x => x.Title).HasMaxLength(300);
        b.Property(x => x.ReviewStatus).HasMaxLength(30);
        b.Property(x => x.EligibilityStatus).HasMaxLength(30);
        b.Property(x => x.ContentHash).HasMaxLength(64);
        b.HasIndex(x => new { x.SetKey, x.VersionNumber }).IsUnique();
        b.HasIndex(x => x.SetKey).IsUnique().HasFilter("is_current_for_selection");
        b.HasIndex(x => new { x.BankId, x.ReviewStatus, x.EligibilityStatus });
        b.HasIndex(x => new { x.BankId, x.DeletedAt });
        b.HasAlternateKey(x => new { x.Id, x.BankId });
        b.HasOne<CatalogBank>().WithMany().HasForeignKey(x => x.BankId).HasPrincipalKey(x => x.BankId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne<ContentStimulusVersion>().WithMany().HasForeignKey(x => x.StimulusVersionId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne<User>().WithMany().HasForeignKey(x => x.CreatedBy).OnDelete(DeleteBehavior.Restrict);
        b.ToTable(t =>
        {
            t.HasCheckConstraint("ck_question_set_version", "version_number > 0");
            t.HasCheckConstraint("ck_question_set_review", "review_status IN ('Draft','InReview','Approved','NeedsChanges','Retired')");
            t.HasCheckConstraint("ck_question_set_eligibility", "eligibility_status IN ('Unvalidated','Pilot','Eligible','Suspended')");
            t.HasCheckConstraint("ck_question_set_current", "NOT is_current_for_selection OR (deleted_at IS NULL AND review_status = 'Approved' AND eligibility_status IN ('Pilot','Eligible'))");
        });
        CatalogMapping.Columns(b);
    }
}

public sealed class QuestionSetItemConfiguration : IEntityTypeConfiguration<QuestionSetItem>
{
    public void Configure(EntityTypeBuilder<QuestionSetItem> b)
    {
        CatalogMapping.Base(b, "question_set_items");
        b.HasIndex(x => new { x.SetVersionId, x.DisplayOrder }).IsUnique();
        b.HasIndex(x => new { x.SetVersionId, x.QuestionVersionId }).IsUnique();
        b.HasOne(x => x.SetVersion).WithMany(x => x.Items).HasForeignKey(x => new { x.SetVersionId, x.BankId }).HasPrincipalKey(x => new { x.Id, x.BankId }).OnDelete(DeleteBehavior.Restrict);
        b.HasOne(x => x.QuestionVersion).WithMany().HasForeignKey(x => new { x.QuestionVersionId, x.BankId }).HasPrincipalKey(x => new { x.Id, x.BankId }).OnDelete(DeleteBehavior.Restrict);
        b.ToTable(t => t.HasCheckConstraint("ck_question_set_item_order", "display_order >= 0"));
        CatalogMapping.Columns(b);
    }
}

public sealed class QuestionSetReviewDecisionConfiguration : IEntityTypeConfiguration<QuestionSetReviewDecision>
{
    public void Configure(EntityTypeBuilder<QuestionSetReviewDecision> b)
    {
        CatalogMapping.Base(b, "question_set_review_decisions");
        b.Property(x => x.Decision).HasMaxLength(30);
        b.Property(x => x.ContentHash).HasMaxLength(64);
        b.HasOne<QuestionSetVersion>().WithMany().HasForeignKey(x => x.SetVersionId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne<User>().WithMany().HasForeignKey(x => x.ReviewerId).OnDelete(DeleteBehavior.Restrict);
        b.HasIndex(x => new { x.SetVersionId, x.CreatedAt });
        b.ToTable(t => t.HasCheckConstraint("ck_question_set_decision", "decision IN ('Approved','NeedsChanges','Retired')"));
        CatalogMapping.Columns(b);
    }
}
