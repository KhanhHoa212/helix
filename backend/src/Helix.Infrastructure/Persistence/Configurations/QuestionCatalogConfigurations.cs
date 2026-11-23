using Helix.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using System.Text.RegularExpressions;

namespace Helix.Infrastructure.Persistence.Configurations;

// All new content tables are additive. Historical Question/Option/Assessment IDs stay untouched.
internal static class CatalogMapping
{
    internal static void Base<T>(EntityTypeBuilder<T> b, string table) where T : Helix.Domain.Common.BaseEntity
    {
        b.ToTable(table);
        b.HasKey(x => x.Id);
        b.Property(x => x.Id).HasColumnName("id").UseIdentityAlwaysColumn();
        b.Property(x => x.CreatedAt).HasColumnName("created_at");
        b.Property(x => x.UpdatedAt).HasColumnName("updated_at").IsConcurrencyToken();
        foreach (var p in b.Metadata.GetProperties())
            if (p.Name is not ("Id" or "CreatedAt" or "UpdatedAt")) p.SetColumnName(Snake(p.Name));
    }
    internal static void Columns<T>(EntityTypeBuilder<T> b) where T : Helix.Domain.Common.BaseEntity
    {
        foreach (var property in b.Metadata.GetProperties())
            if (property.Name is not ("Id" or "CreatedAt" or "UpdatedAt")) property.SetColumnName(Snake(property.Name));
    }
    internal static string Snake(string name) => Regex.Replace(name, "([a-z0-9])([A-Z])", "$1_$2").ToLowerInvariant();
}

public sealed class LearningObjectiveConfiguration : IEntityTypeConfiguration<LearningObjective>
{
    public void Configure(EntityTypeBuilder<LearningObjective> b)
    {
        CatalogMapping.Base(b, "learning_objectives");
        b.Property(x => x.Code).HasMaxLength(120);
        b.Property(x => x.LabelEn).HasMaxLength(300);
        b.Property(x => x.LabelVi).HasMaxLength(300);
        b.HasIndex(x => x.Code).IsUnique();
        b.HasOne<SkillArea>().WithMany().HasForeignKey(x => x.SkillAreaId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne<LearningObjective>().WithMany().HasForeignKey(x => x.ParentId).OnDelete(DeleteBehavior.Restrict);
        CatalogMapping.Columns(b);
    }
}

public sealed class ContentTopicConfiguration : IEntityTypeConfiguration<ContentTopic>
{
    public void Configure(EntityTypeBuilder<ContentTopic> b)
    {
        CatalogMapping.Base(b, "content_topics");
        b.Property(x => x.Code).HasMaxLength(120);
        b.Property(x => x.LabelEn).HasMaxLength(300);
        b.Property(x => x.LabelVi).HasMaxLength(300);
        b.HasIndex(x => x.Code).IsUnique();
        b.HasOne<ContentTopic>().WithMany().HasForeignKey(x => x.ParentId).OnDelete(DeleteBehavior.Restrict);
        CatalogMapping.Columns(b);
    }
}

public sealed class CatalogBankConfiguration : IEntityTypeConfiguration<CatalogBank>
{
    public void Configure(EntityTypeBuilder<CatalogBank> b)
    {
        CatalogMapping.Base(b, "catalog_banks");
        b.Property(x => x.Status).HasMaxLength(30);
        b.Property(x => x.ManagementScope).HasMaxLength(40);
        b.HasAlternateKey(x => x.BankId);
        b.HasOne(x => x.Bank).WithMany().HasForeignKey(x => x.BankId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne<User>().WithMany().HasForeignKey(x => x.ManagedBy).OnDelete(DeleteBehavior.Restrict);
        b.HasOne<User>().WithMany().HasForeignKey(x => x.LegacyPlacementRetiredBy).OnDelete(DeleteBehavior.Restrict);
        b.ToTable(t => t.HasCheckConstraint("ck_catalog_legacy_cutover_pair",
            "(legacy_placement_retired_at IS NULL) = (legacy_placement_retired_by IS NULL)"));
        b.ToTable(t => t.HasCheckConstraint("ck_catalog_banks_status", "status IN ('Draft','Active','Suspended','Retired')"));
        CatalogMapping.Columns(b);
    }
}

public sealed class SourceDocumentVersionConfiguration : IEntityTypeConfiguration<SourceDocumentVersion>
{
    public void Configure(EntityTypeBuilder<SourceDocumentVersion> b)
    {
        CatalogMapping.Base(b, "source_document_versions");
        b.Property(x => x.DocumentKey).HasMaxLength(120);
        b.Property(x => x.StorageKey).HasMaxLength(1000);
        b.Property(x => x.Sha256).HasMaxLength(64);
        b.Property(x => x.MediaType).HasMaxLength(120);
        b.Property(x => x.UsageScope).HasMaxLength(30);
        b.Property(x => x.ExtractionStatus).HasMaxLength(30);
        b.Property(x => x.ExtractionWarningsJson).HasColumnType("jsonb").HasDefaultValue("[]");
        b.HasIndex(x => new { x.DocumentKey, x.VersionNumber }).IsUnique();
        b.HasOne<Material>().WithMany().HasForeignKey(x => x.MaterialId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne<CatalogBank>().WithMany().HasForeignKey(x => x.BankId).HasPrincipalKey(x => x.BankId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne<User>().WithMany().HasForeignKey(x => x.CreatedBy).OnDelete(DeleteBehavior.Restrict);
        b.ToTable(t => t.HasCheckConstraint("ck_source_document_version", "version_number > 0"));
        CatalogMapping.Columns(b);
    }
}

public sealed class SourceSegmentConfiguration : IEntityTypeConfiguration<SourceSegment>
{
    public void Configure(EntityTypeBuilder<SourceSegment> b)
    {
        CatalogMapping.Base(b, "source_segments");
        b.Property(x => x.LocatorJson).HasColumnType("jsonb");
        b.Property(x => x.WarningsJson).HasColumnType("jsonb");
        b.Property(x => x.ExtractionMethod).HasMaxLength(60);
        b.HasIndex(x => new { x.DocumentVersionId, x.PageNumber });
        b.HasOne<SourceDocumentVersion>().WithMany().HasForeignKey(x => x.DocumentVersionId).OnDelete(DeleteBehavior.Restrict);
        b.ToTable(t => t.HasCheckConstraint("ck_source_segment_page", "page_number IS NULL OR page_number > 0"));
        CatalogMapping.Columns(b);
    }
}

public sealed class ContentStimulusConfiguration : IEntityTypeConfiguration<ContentStimulus>
{
    public void Configure(EntityTypeBuilder<ContentStimulus> b)
    {
        CatalogMapping.Base(b, "content_stimuli");
        b.Property(x => x.StimulusKey).HasMaxLength(120);
        b.Property(x => x.Kind).HasMaxLength(30);
        b.Property(x => x.Status).HasMaxLength(30);
        b.HasIndex(x => x.StimulusKey).IsUnique();
        b.HasOne(x => x.Bank).WithMany().HasForeignKey(x => x.BankId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne<ContentStimulus>().WithMany().HasForeignKey(x => x.OriginStimulusId).OnDelete(DeleteBehavior.Restrict);
        b.ToTable(t =>
        {
            t.HasCheckConstraint("ck_content_stimulus_kind", "kind IN ('Reading','Listening')");
            t.HasCheckConstraint("ck_content_stimulus_status", "status IN ('Draft','Active','Suspended','Retired')");
        });
        CatalogMapping.Columns(b);
    }
}

public sealed class ContentStimulusVersionConfiguration : IEntityTypeConfiguration<ContentStimulusVersion>
{
    public void Configure(EntityTypeBuilder<ContentStimulusVersion> b)
    {
        CatalogMapping.Base(b, "content_stimulus_versions");
        b.Property(x => x.StimulusKey).HasMaxLength(120);
        b.Property(x => x.Title).HasMaxLength(300);
        b.Property(x => x.ContentFormat).HasMaxLength(30);
        b.HasOne(x => x.Stimulus).WithMany().HasForeignKey(x => x.StimulusId).OnDelete(DeleteBehavior.Restrict);
        b.HasIndex(x => new { x.StimulusId, x.VersionNumber }).IsUnique();
        b.Property(x => x.Kind).HasMaxLength(30);
        b.Property(x => x.AudioStorageKey).HasMaxLength(1000);
        b.Property(x => x.ContentHash).HasMaxLength(64);
        b.HasIndex(x => new { x.StimulusKey, x.VersionNumber }).IsUnique();
        b.HasOne<SourceSegment>().WithMany().HasForeignKey(x => x.SourceSegmentId).OnDelete(DeleteBehavior.Restrict);
        b.ToTable(t =>
        {
            t.HasCheckConstraint("ck_stimulus_version", "version_number > 0 AND body_schema_version > 0 AND (duration_milliseconds IS NULL OR duration_milliseconds > 0)");
            t.HasCheckConstraint("ck_stimulus_content", "(kind = 'Reading' AND length(trim(text)) > 0) OR (kind = 'Listening' AND length(trim(audio_storage_key)) > 0)");
        });
        CatalogMapping.Columns(b);
    }
}

public sealed class QuestionFamilyConfiguration : IEntityTypeConfiguration<QuestionFamily>
{
    public void Configure(EntityTypeBuilder<QuestionFamily> b)
    {
        CatalogMapping.Base(b, "question_families");
        b.Property(x => x.Code).HasMaxLength(150);
        b.Property(x => x.ProtectedPurpose).HasMaxLength(30);
        b.HasIndex(x => x.Code).IsUnique();
        b.ToTable(t => t.HasCheckConstraint("ck_question_family_purpose", "protected_purpose IN ('None','Placement')"));
        CatalogMapping.Columns(b);
    }
}

public sealed class ContentJobConfiguration : IEntityTypeConfiguration<ContentJob>
{
    public void Configure(EntityTypeBuilder<ContentJob> b)
    {
        CatalogMapping.Base(b, "content_jobs");
        b.Property(x => x.Kind).HasMaxLength(40);
        b.Property(x => x.Status).HasMaxLength(30);
        b.Property(x => x.ParametersJson).HasColumnType("jsonb");
        b.Property(x => x.ResultManifestJson).HasColumnType("jsonb");
        b.Property(x => x.IdempotencyKey).HasMaxLength(150);
        b.Property(x => x.ErrorCode).HasMaxLength(120);
        b.HasIndex(x => new { x.RequestedBy, x.IdempotencyKey }).IsUnique().HasFilter("idempotency_key IS NOT NULL");
        b.HasIndex(x => new { x.Status, x.CreatedAt });
        b.HasOne<SourceDocumentVersion>().WithMany().HasForeignKey(x => x.SourceDocumentVersionId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne<CatalogBank>().WithMany().HasForeignKey(x => x.BankId).HasPrincipalKey(x => x.BankId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne<User>().WithMany().HasForeignKey(x => x.RequestedBy).OnDelete(DeleteBehavior.Restrict);
        b.ToTable(t => t.HasCheckConstraint("ck_content_job_status", "status IN ('Queued','Processing','Review','Completed','Failed','Cancelled')"));
        CatalogMapping.Columns(b);
    }
}

public sealed class QuestionContentVersionConfiguration : IEntityTypeConfiguration<QuestionContentVersion>
{
    public void Configure(EntityTypeBuilder<QuestionContentVersion> b)
    {
        CatalogMapping.Base(b, "question_content_versions");
        b.Property(x => x.Type).HasMaxLength(30);
        b.Property(x => x.TargetCefr).HasMaxLength(10);
        b.Property(x => x.LegacyCourseLevel).HasMaxLength(30);
        b.Property(x => x.PayloadJson).HasColumnType("jsonb");
        b.Property(x => x.ExplanationJson).HasColumnType("jsonb");
        b.Property(x => x.MaxPoints).HasPrecision(8, 2);
        b.Property(x => x.ContentHash).HasMaxLength(64);
        b.Property(x => x.GradingPolicyVersion).HasMaxLength(60);
        b.Property(x => x.OriginKind).HasMaxLength(40);
        b.Property(x => x.ReviewStatus).HasMaxLength(30);
        b.Property(x => x.EligibilityStatus).HasMaxLength(30);
        b.Property(x => x.DuplicateFingerprint).HasMaxLength(64);
        b.HasIndex(x => x.DuplicateFingerprint);
        b.HasIndex(x => new { x.DeletedAt, x.BankId });
        b.HasIndex(x => new { x.QuestionId, x.VersionNumber }).IsUnique();
        b.HasIndex(x => new { x.ReviewStatus, x.EligibilityStatus, x.TargetCefr });
        b.HasOne(x => x.Question).WithMany().HasForeignKey(x => new { x.QuestionId, x.BankId }).HasPrincipalKey(x => new { x.Id, x.BankId }).OnDelete(DeleteBehavior.Restrict);
        b.HasOne<QuestionContentVersion>().WithMany().HasForeignKey(x => x.SupersedesVersionId).OnDelete(DeleteBehavior.Restrict);
        b.HasAlternateKey(x => new { x.Id, x.BankId });
        b.HasIndex(x => x.QuestionId).IsUnique().HasFilter("is_current_for_selection");
        b.HasOne<SkillArea>().WithMany().HasForeignKey(x => x.SkillAreaId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne(x => x.Family).WithMany().HasForeignKey(x => x.FamilyId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne<ContentStimulusVersion>().WithMany().HasForeignKey(x => x.StimulusVersionId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne<SourceSegment>().WithMany().HasForeignKey(x => x.SourceSegmentId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne<ContentJob>().WithMany().HasForeignKey(x => x.ContentJobId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne<User>().WithMany().HasForeignKey(x => x.CreatedBy).OnDelete(DeleteBehavior.Restrict);
        b.ToTable(t =>
        {
            t.HasCheckConstraint("ck_question_current_selection", "NOT is_current_for_selection OR (deleted_at IS NULL AND review_status = 'Approved' AND eligibility_status IN ('Pilot','Eligible'))");
            t.HasCheckConstraint("ck_question_content_version", "version_number > 0 AND payload_schema_version > 0 AND max_points > 0");
            t.HasCheckConstraint("ck_question_content_review", "review_status IN ('Draft','InReview','Approved','NeedsChanges','LegacyUnreviewed','Retired')");
            t.HasCheckConstraint("ck_question_content_eligibility", "eligibility_status IN ('Unvalidated','Pilot','Eligible','Suspended')");
            t.HasCheckConstraint("ck_question_target_cefr", "target_cefr IS NULL OR target_cefr IN ('PreA1','A1','A2','B1','B2','C1','C2')");
        });
        CatalogMapping.Columns(b);
    }
}

public sealed class QuestionVersionOptionConfiguration : IEntityTypeConfiguration<QuestionVersionOption>
{
    public void Configure(EntityTypeBuilder<QuestionVersionOption> b)
    {
        CatalogMapping.Base(b, "question_version_options");
        b.Property(x => x.OptionKey).HasMaxLength(64);
        b.HasIndex(x => new { x.QuestionVersionId, x.OptionKey }).IsUnique();
        b.HasIndex(x => new { x.QuestionVersionId, x.DisplayOrder }).IsUnique();
        b.HasOne(x => x.QuestionVersion).WithMany(x => x.Options).HasForeignKey(x => x.QuestionVersionId).OnDelete(DeleteBehavior.Restrict);
        // Provenance only: the sealed snapshot owns its options independently of mutable legacy rows.
        b.ToTable(t => t.HasCheckConstraint("ck_question_option_order", "display_order >= 0"));
        CatalogMapping.Columns(b);
    }
}

public sealed class QuestionObjectiveLinkConfiguration : IEntityTypeConfiguration<QuestionObjectiveLink>
{
    public void Configure(EntityTypeBuilder<QuestionObjectiveLink> b)
    {
        CatalogMapping.Base(b, "question_objectives");
        b.HasIndex(x => new { x.QuestionVersionId, x.ObjectiveId }).IsUnique();
        b.HasIndex(x => x.QuestionVersionId).IsUnique().HasFilter("is_primary");
        b.HasOne(x => x.QuestionVersion).WithMany(x => x.Objectives).HasForeignKey(x => x.QuestionVersionId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne<LearningObjective>().WithMany().HasForeignKey(x => x.ObjectiveId).OnDelete(DeleteBehavior.Restrict);
        CatalogMapping.Columns(b);
    }
}

public sealed class QuestionTopicLinkConfiguration : IEntityTypeConfiguration<QuestionTopicLink>
{
    public void Configure(EntityTypeBuilder<QuestionTopicLink> b)
    {
        CatalogMapping.Base(b, "question_topics");
        b.HasIndex(x => new { x.QuestionVersionId, x.TopicId }).IsUnique();
        b.HasOne<QuestionContentVersion>().WithMany().HasForeignKey(x => x.QuestionVersionId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne<ContentTopic>().WithMany().HasForeignKey(x => x.TopicId).OnDelete(DeleteBehavior.Restrict);
        CatalogMapping.Columns(b);
    }
}

public sealed class QuestionReviewDecisionConfiguration : IEntityTypeConfiguration<QuestionReviewDecision>
{
    public void Configure(EntityTypeBuilder<QuestionReviewDecision> b)
    {
        CatalogMapping.Base(b, "question_review_decisions");
        b.Property(x => x.Decision).HasMaxLength(30);
        b.Property(x => x.ContentHash).HasMaxLength(64);
        b.HasIndex(x => new { x.QuestionVersionId, x.CreatedAt });
        b.HasOne<QuestionContentVersion>().WithMany().HasForeignKey(x => x.QuestionVersionId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne<User>().WithMany().HasForeignKey(x => x.ReviewerId).OnDelete(DeleteBehavior.Restrict);
        b.ToTable(t => t.HasCheckConstraint("ck_question_review_decision", "decision IN ('Approved','NeedsChanges','Retired')"));
        CatalogMapping.Columns(b);
    }
}
