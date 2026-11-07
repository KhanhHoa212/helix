using Helix.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Helix.Infrastructure.Persistence.Configurations;

public sealed class LearningActivityVersionConfiguration : IEntityTypeConfiguration<LearningActivityVersion>
{
    public void Configure(EntityTypeBuilder<LearningActivityVersion> b)
    {
        CatalogMapping.Base(b, "learning_activity_versions");
        b.Property(x => x.ActivityKey).HasMaxLength(120);
        b.Property(x => x.Title).HasMaxLength(300);
        b.Property(x => x.ReviewStatus).HasMaxLength(30);
        b.Property(x => x.ContentHash).HasMaxLength(64);
        b.Property(x => x.PolicyJson).HasColumnType("jsonb");
        b.HasOne<CatalogBank>().WithMany().HasForeignKey(x => x.BankId).HasPrincipalKey(x => x.BankId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne<LearningObjective>().WithMany().HasForeignKey(x => x.PrimaryObjectiveId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne<User>().WithMany().HasForeignKey(x => x.CreatedBy).OnDelete(DeleteBehavior.Restrict);
        b.HasIndex(x => new { x.ActivityKey, x.VersionNumber }).IsUnique();
        b.HasIndex(x => x.ActivityKey).IsUnique().HasFilter("is_current_for_selection");
        b.HasIndex(x => new { x.BankId, x.ReviewStatus });
        b.ToTable(t => { t.HasCheckConstraint("ck_activity_version", "version_number > 0 AND review_status IN ('Draft','InReview','Approved','NeedsChanges','Retired')"); t.HasCheckConstraint("ck_activity_current", "NOT is_current_for_selection OR (review_status = 'Approved' AND sealed_at IS NOT NULL)"); }); CatalogMapping.Columns(b);
    }
}
public sealed class LearningActivityStepConfiguration : IEntityTypeConfiguration<LearningActivityStep>
{
    public void Configure(EntityTypeBuilder<LearningActivityStep> b)
    {
        CatalogMapping.Base(b, "learning_activity_steps");
        b.Property(x => x.Kind).HasMaxLength(30);
        b.Property(x => x.MetadataJson).HasColumnType("jsonb");
        b.HasOne<LearningActivityVersion>().WithMany().HasForeignKey(x => x.ActivityVersionId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne<QuestionSetVersion>().WithMany().HasForeignKey(x => x.QuestionSetVersionId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne<ContentStimulusVersion>().WithMany().HasForeignKey(x => x.StimulusVersionId).OnDelete(DeleteBehavior.Restrict);
        b.HasIndex(x => new { x.ActivityVersionId, x.SequenceNo }).IsUnique();
        b.ToTable(t => { t.HasCheckConstraint("ck_activity_step_order", "sequence_no > 0"); t.HasCheckConstraint("ck_activity_step_target", "(kind = 'Explanation' AND instruction_text IS NOT NULL AND question_set_version_id IS NULL AND stimulus_version_id IS NULL) OR (kind = 'Stimulus' AND stimulus_version_id IS NOT NULL AND question_set_version_id IS NULL) OR (kind IN ('Practice','Review') AND question_set_version_id IS NOT NULL AND stimulus_version_id IS NULL)"); }); CatalogMapping.Columns(b);
    }
}
public sealed class LearningActivityReviewDecisionConfiguration : IEntityTypeConfiguration<LearningActivityReviewDecision>
{
    public void Configure(EntityTypeBuilder<LearningActivityReviewDecision> b)
    {
        CatalogMapping.Base(b, "learning_activity_review_decisions");
        b.Property(x => x.Decision).HasMaxLength(30);
        b.Property(x => x.ContentHash).HasMaxLength(64);
        b.HasOne<LearningActivityVersion>().WithMany().HasForeignKey(x => x.ActivityVersionId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne<User>().WithMany().HasForeignKey(x => x.ReviewerId).OnDelete(DeleteBehavior.Restrict);
        b.HasIndex(x => new { x.ActivityVersionId, x.CreatedAt });
        b.ToTable(t => t.HasCheckConstraint("ck_activity_review_decision", "decision IN ('Approved','NeedsChanges','Retired')")); CatalogMapping.Columns(b);
    }
}
public sealed class StudentLearningPlanConfiguration : IEntityTypeConfiguration<StudentLearningPlan>
{
    public void Configure(EntityTypeBuilder<StudentLearningPlan> b)
    {
        CatalogMapping.Base(b, "student_learning_plans");
        b.Property(x => x.Goal).HasMaxLength(1000);
        b.Property(x => x.Status).HasMaxLength(30);
        b.Property(x => x.BasisProfileRevision).HasMaxLength(150);
        b.Property(x => x.PreferencesJson).HasColumnType("jsonb");
        b.HasOne<User>().WithMany().HasForeignKey(x => x.StudentId).OnDelete(DeleteBehavior.Restrict);
        b.HasAlternateKey(x => new { x.Id, x.StudentId });
        b.HasIndex(x => new { x.StudentId, x.Status });
        b.ToTable(t => t.HasCheckConstraint("ck_learning_plan_state", "status IN ('Active','Paused','Completed') AND revision >= 0 AND jsonb_typeof(preferences_json) = 'object'")); CatalogMapping.Columns(b);
    }
}
public sealed class StudentPlanStepConfiguration : IEntityTypeConfiguration<StudentPlanStep>
{
    public void Configure(EntityTypeBuilder<StudentPlanStep> b)
    {
        CatalogMapping.Base(b, "student_plan_steps");
        b.Property(x => x.Status).HasMaxLength(30);
        b.Property(x => x.RecommendationReasonJson).HasColumnType("jsonb");
        b.HasOne<StudentLearningPlan>().WithMany().HasForeignKey(x => x.PlanId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne<LearningActivityVersion>().WithMany().HasForeignKey(x => x.ActivityVersionId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne<StudentPlanStep>().WithMany().HasForeignKey(x => x.ReviewOfStepId).OnDelete(DeleteBehavior.Restrict);
        b.HasIndex(x => new { x.PlanId, x.SequenceNo }).IsUnique();
        b.HasIndex(x => x.PlanId).IsUnique().HasFilter("status = 'InProgress'");
        b.ToTable(t => t.HasCheckConstraint("ck_plan_step_state", "status IN ('Queued','InProgress','Completed','Skipped') AND sequence_no > 0")); CatalogMapping.Columns(b);
    }
}
public sealed class StudySessionProgressConfiguration : IEntityTypeConfiguration<StudySession>
{
    public void Configure(EntityTypeBuilder<StudySession> b)
    {
        b.Property(x => x.PlanId).HasColumnName("plan_id");
        b.Property(x => x.CurrentPlanStepId).HasColumnName("current_plan_step_id");
        b.HasOne<StudentLearningPlan>().WithMany().HasForeignKey(x => new { x.PlanId, x.StudentId }).HasPrincipalKey(x => new { x.Id, x.StudentId }).OnDelete(DeleteBehavior.Restrict);
        b.HasOne<StudentPlanStep>().WithMany().HasForeignKey(x => x.CurrentPlanStepId).OnDelete(DeleteBehavior.Restrict);
        b.HasIndex(x => x.CurrentPlanStepId).IsUnique().HasFilter("current_plan_step_id IS NOT NULL AND status IN ('Running','Paused')");
        b.ToTable(t => t.HasCheckConstraint("ck_session_plan_step", "current_plan_step_id IS NULL OR plan_id IS NOT NULL"));
    }
}
public sealed class DeliveryActivityStepConfiguration : IEntityTypeConfiguration<DeliveryBlock>
{
    public void Configure(EntityTypeBuilder<DeliveryBlock> b)
    {
        b.Property(x => x.ActivityStepId).HasColumnName("activity_step_id");
        b.Property(x => x.PlanStepId).HasColumnName("plan_step_id"); b.HasOne<StudentPlanStep>().WithMany().HasForeignKey(x => x.PlanStepId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne<LearningActivityStep>().WithMany().HasForeignKey(x => x.ActivityStepId).OnDelete(DeleteBehavior.Restrict);
        b.ToTable(t => t.HasCheckConstraint("ck_delivery_activity_parent", "(activity_step_id IS NULL AND plan_step_id IS NULL) OR (activity_step_id IS NOT NULL AND plan_step_id IS NOT NULL AND study_session_id IS NOT NULL)"));
    }
}
