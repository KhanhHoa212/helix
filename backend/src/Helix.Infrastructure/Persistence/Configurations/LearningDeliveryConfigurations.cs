using Helix.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Helix.Infrastructure.Persistence.Configurations;

public sealed class PlacementBlueprintVersionConfiguration : IEntityTypeConfiguration<PlacementBlueprintVersion>
{
    public void Configure(EntityTypeBuilder<PlacementBlueprintVersion> b)
    {
        CatalogMapping.Base(b, "placement_blueprint_versions");
        b.Property(x => x.Code).HasMaxLength(120);
        b.Property(x => x.ScopeKey).HasMaxLength(120);
        b.Property(x => x.Status).HasMaxLength(30);
        b.Property(x => x.AlgorithmVersion).HasMaxLength(80);
        b.Property(x => x.CoverageJson).HasColumnType("jsonb");
        b.Property(x => x.RoutingJson).HasColumnType("jsonb");
        b.Property(x => x.StoppingPolicyJson).HasColumnType("jsonb");
        b.Property(x => x.TimePolicyJson).HasColumnType("jsonb");
        b.Property(x => x.ReleasePolicyJson).HasColumnType("jsonb");
        b.HasIndex(x => new { x.Code, x.VersionNumber }).IsUnique();
        b.HasIndex(x => new { x.BankId, x.ScopeKey }).IsUnique().HasFilter("status = 'Published'");
        b.HasOne<CatalogBank>().WithMany().HasForeignKey(x => x.BankId).HasPrincipalKey(x => x.BankId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne<User>().WithMany().HasForeignKey(x => x.CreatedBy).OnDelete(DeleteBehavior.Restrict);
        b.ToTable(t => { t.HasCheckConstraint("ck_blueprint_version", "version_number > 0 AND schema_version > 0"); t.HasCheckConstraint("ck_blueprint_status", "status IN ('Draft','Published','Retired')"); });
        CatalogMapping.Columns(b);
    }
}
public sealed class StudySessionConfiguration : IEntityTypeConfiguration<StudySession>
{
    public void Configure(EntityTypeBuilder<StudySession> b)
    {
        CatalogMapping.Base(b, "study_sessions");
        b.Property(x => x.Status).HasMaxLength(30);
        b.HasOne<User>().WithMany().HasForeignKey(x => x.StudentId).OnDelete(DeleteBehavior.Restrict);
        b.HasIndex(x => new { x.StudentId, x.LastActiveAt });
        b.ToTable(t => { t.HasCheckConstraint("ck_study_session_state", "status IN ('Running','Paused','Completed') AND revision >= 0"); t.HasCheckConstraint("ck_study_session_time", "last_active_at >= started_at AND (completed_at IS NULL OR completed_at >= started_at)"); });
        CatalogMapping.Columns(b);
    }
}
public sealed class DeliveryBlockConfiguration : IEntityTypeConfiguration<DeliveryBlock>
{
    public void Configure(EntityTypeBuilder<DeliveryBlock> b)
    {
        CatalogMapping.Base(b, "delivery_blocks");
        b.Property(x => x.Status).HasMaxLength(30);
        b.Property(x => x.IdempotencyKey).HasMaxLength(150);
        b.Property(x => x.PolicySnapshotJson).HasColumnType("jsonb");
        b.HasOne<AssessmentAttempt>().WithMany().HasForeignKey(x => x.AssessmentAttemptId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne<StudySession>().WithMany().HasForeignKey(x => x.StudySessionId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne<QuestionSetVersion>().WithMany().HasForeignKey(x => x.QuestionSetVersionId).OnDelete(DeleteBehavior.Restrict);
        b.HasIndex(x => new { x.AssessmentAttemptId, x.SequenceNo }).IsUnique().HasFilter("assessment_attempt_id IS NOT NULL");
        b.HasIndex(x => new { x.StudySessionId, x.SequenceNo }).IsUnique().HasFilter("study_session_id IS NOT NULL");
        b.HasIndex(x => new { x.AssessmentAttemptId, x.IdempotencyKey }).IsUnique().HasFilter("assessment_attempt_id IS NOT NULL");
        b.HasIndex(x => new { x.StudySessionId, x.IdempotencyKey }).IsUnique().HasFilter("study_session_id IS NOT NULL");
        b.ToTable(t => { t.HasCheckConstraint("ck_delivery_parent", "(assessment_attempt_id IS NOT NULL)::integer + (study_session_id IS NOT NULL)::integer = 1"); t.HasCheckConstraint("ck_delivery_state", "status IN ('Allocated','Delivered','Submitted','Invalidated') AND sequence_no > 0 AND revision >= 0 AND length(trim(idempotency_key)) > 0"); });
        CatalogMapping.Columns(b);
    }
}
public sealed class DeliveryItemConfiguration : IEntityTypeConfiguration<DeliveryItem>
{
    public void Configure(EntityTypeBuilder<DeliveryItem> b)
    {
        CatalogMapping.Base(b, "delivery_items");
        b.Property(x => x.MaxPointsSnapshot).HasPrecision(8, 2);
        b.Property(x => x.OptionOrderJson).HasColumnType("jsonb");
        b.Property(x => x.SelectionReasonJson).HasColumnType("jsonb");
        b.HasAlternateKey(x => new { x.Id, x.QuestionVersionId });
        b.HasOne<DeliveryBlock>().WithMany().HasForeignKey(x => x.BlockId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne<QuestionContentVersion>().WithMany().HasForeignKey(x => x.QuestionVersionId).OnDelete(DeleteBehavior.Restrict);
        b.HasIndex(x => new { x.BlockId, x.SequenceNo }).IsUnique();
        b.HasIndex(x => new { x.BlockId, x.QuestionVersionId }).IsUnique();
        b.ToTable(t => t.HasCheckConstraint("ck_delivery_item", "sequence_no > 0 AND max_points_snapshot > 0 AND jsonb_typeof(option_order_json) = 'array'"));
        CatalogMapping.Columns(b);
    }
}
public sealed class DeliveryResponseDraftConfiguration : IEntityTypeConfiguration<DeliveryResponseDraft>
{
    public void Configure(EntityTypeBuilder<DeliveryResponseDraft> b)
    {
        CatalogMapping.Base(b, "delivery_response_drafts");
        b.Property(x => x.ResponseJson).HasColumnType("jsonb");
        b.HasIndex(x => x.DeliveryItemId).IsUnique();
        b.HasOne<DeliveryItem>().WithMany().HasForeignKey(x => x.DeliveryItemId).OnDelete(DeleteBehavior.Restrict);
        b.ToTable(t => t.HasCheckConstraint("ck_response_draft", "revision >= 0 AND jsonb_typeof(response_json) = 'object'")); CatalogMapping.Columns(b);
    }
}
public sealed class DeliveryResponseConfiguration : IEntityTypeConfiguration<DeliveryResponse>
{
    public void Configure(EntityTypeBuilder<DeliveryResponse> b)
    {
        CatalogMapping.Base(b, "delivery_responses");
        b.Property(x => x.ResponsePayloadJson).HasColumnType("jsonb");
        b.Property(x => x.AssistanceFlagsJson).HasColumnType("jsonb");
        b.HasIndex(x => x.DeliveryItemId).IsUnique();
        b.HasAlternateKey(x => new { x.Id, x.QuestionVersionId });
        b.HasOne<DeliveryItem>().WithMany().HasForeignKey(x => new { x.DeliveryItemId, x.QuestionVersionId }).HasPrincipalKey(x => new { x.Id, x.QuestionVersionId }).OnDelete(DeleteBehavior.Restrict);
        b.ToTable(t => t.HasCheckConstraint("ck_response_payload", "jsonb_typeof(response_payload_json) = 'object' AND jsonb_typeof(assistance_flags_json) = 'object' AND (elapsed_milliseconds IS NULL OR elapsed_milliseconds >= 0)")); CatalogMapping.Columns(b);
    }
}
public sealed class ResponseSelectedOptionConfiguration : IEntityTypeConfiguration<ResponseSelectedOption>
{
    public void Configure(EntityTypeBuilder<ResponseSelectedOption> b)
    {
        CatalogMapping.Base(b, "response_selected_options");
        b.Property(x => x.OptionKey).HasMaxLength(64);
        b.HasIndex(x => new { x.ResponseId, x.OptionKey }).IsUnique();
        b.HasOne<DeliveryResponse>().WithMany().HasForeignKey(x => new { x.ResponseId, x.QuestionVersionId }).HasPrincipalKey(x => new { x.Id, x.QuestionVersionId }).OnDelete(DeleteBehavior.Restrict);
        b.HasOne<QuestionVersionOption>().WithMany().HasForeignKey(x => new { x.QuestionVersionId, x.OptionKey }).HasPrincipalKey(x => new { x.QuestionVersionId, x.OptionKey }).OnDelete(DeleteBehavior.Restrict); CatalogMapping.Columns(b);
    }
}
public sealed class ResponseEvaluationConfiguration : IEntityTypeConfiguration<ResponseEvaluation>
{
    public void Configure(EntityTypeBuilder<ResponseEvaluation> b)
    {
        CatalogMapping.Base(b, "response_evaluations");
        b.Property(x => x.GradingPolicyVersion).HasMaxLength(80);
        b.Property(x => x.EvaluatorKind).HasMaxLength(30);
        b.Property(x => x.State).HasMaxLength(30);
        b.Property(x => x.EarnedPoints).HasPrecision(8, 2);
        b.Property(x => x.MaxPoints).HasPrecision(8, 2);
        b.Property(x => x.FeedbackJson).HasColumnType("jsonb");
        b.HasOne<DeliveryResponse>().WithMany().HasForeignKey(x => x.ResponseId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne<ResponseEvaluation>().WithMany().HasForeignKey(x => x.SupersedesId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne<User>().WithMany().HasForeignKey(x => x.EvaluatedBy).OnDelete(DeleteBehavior.Restrict);
        b.HasIndex(x => new { x.ResponseId, x.RevisionNumber }).IsUnique();
        b.HasIndex(x => x.ResponseId).IsUnique().HasFilter("is_current");
        b.ToTable(t => { t.HasCheckConstraint("ck_evaluation_points", "revision_number > 0 AND max_points > 0 AND (earned_points IS NULL OR earned_points BETWEEN 0 AND max_points)"); t.HasCheckConstraint("ck_evaluation_authority", "evaluator_kind IN ('System','AI','Mentor') AND state IN ('Provisional','Published','Withdrawn') AND (state <> 'Published' OR (earned_points IS NOT NULL AND evaluator_kind <> 'AI'))"); }); CatalogMapping.Columns(b);
    }
}
public sealed class ContentAudioAccessConfiguration : IEntityTypeConfiguration<ContentAudioAccess>
{
    public void Configure(EntityTypeBuilder<ContentAudioAccess> b)
    {
        CatalogMapping.Base(b, "content_audio_accesses");
        b.Property(x => x.RequestKey).HasMaxLength(150);
        b.Property(x => x.Status).HasMaxLength(30);
        b.Property(x => x.ErrorCode).HasMaxLength(120);
        b.HasOne<DeliveryBlock>().WithMany().HasForeignKey(x => x.BlockId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne<ContentStimulusVersion>().WithMany().HasForeignKey(x => x.StimulusVersionId).OnDelete(DeleteBehavior.Restrict);
        b.HasIndex(x => new { x.BlockId, x.RequestKey }).IsUnique();
        b.HasIndex(x => new { x.BlockId, x.StimulusVersionId, x.GrantNumber }).IsUnique().HasFilter("status = 'Granted'");
        b.ToTable(t => t.HasCheckConstraint("ck_audio_grant", "grant_number > 0 AND length(trim(request_key)) > 0 AND status IN ('Granted','Failed')")); CatalogMapping.Columns(b);
    }
}
public sealed class StudentContentExposureConfiguration : IEntityTypeConfiguration<StudentContentExposure>
{
    public void Configure(EntityTypeBuilder<StudentContentExposure> b)
    {
        CatalogMapping.Base(b, "student_content_exposures");
        b.HasOne<User>().WithMany().HasForeignKey(x => x.StudentId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne<DeliveryBlock>().WithMany().HasForeignKey(x => x.BlockId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne<QuestionFamily>().WithMany().HasForeignKey(x => x.QuestionFamilyId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne<ContentStimulus>().WithMany().HasForeignKey(x => x.StimulusId).OnDelete(DeleteBehavior.Restrict);
        b.HasIndex(x => new { x.StudentId, x.BlockId, x.QuestionFamilyId }).IsUnique().HasFilter("question_family_id IS NOT NULL");
        b.HasIndex(x => new { x.StudentId, x.BlockId, x.StimulusId }).IsUnique().HasFilter("stimulus_id IS NOT NULL");
        b.HasIndex(x => new { x.StudentId, x.DeliveredAt });
        b.ToTable(t => t.HasCheckConstraint("ck_exposure_target", "(question_family_id IS NOT NULL)::integer + (stimulus_id IS NOT NULL)::integer = 1")); CatalogMapping.Columns(b);
    }
}
public sealed class AssessmentDeliveryConfigConfiguration : IEntityTypeConfiguration<AssessmentDeliveryConfig>
{
    public void Configure(EntityTypeBuilder<AssessmentDeliveryConfig> b)
    {
        CatalogMapping.Base(b, "assessment_delivery_configs");
        b.HasIndex(x => x.AssessmentId).IsUnique(); b.HasIndex(x => x.BlueprintVersionId).IsUnique();
        b.HasOne<Assessment>().WithMany().HasForeignKey(x => x.AssessmentId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne<PlacementBlueprintVersion>().WithMany().HasForeignKey(x => x.BlueprintVersionId).OnDelete(DeleteBehavior.Restrict);
        CatalogMapping.Columns(b);
    }
}
public sealed class AttemptDeliverySnapshotConfiguration : IEntityTypeConfiguration<AttemptDeliverySnapshot>
{
    public void Configure(EntityTypeBuilder<AttemptDeliverySnapshot> b)
    {
        CatalogMapping.Base(b, "attempt_delivery_snapshots"); b.Property(x => x.AlgorithmVersion).HasMaxLength(80); b.Property(x => x.PolicySnapshotJson).HasColumnType("jsonb");
        b.HasIndex(x => x.AttemptId).IsUnique();
        b.HasOne<AssessmentAttempt>().WithMany().HasForeignKey(x => x.AttemptId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne<PlacementBlueprintVersion>().WithMany().HasForeignKey(x => x.BlueprintVersionId).OnDelete(DeleteBehavior.Restrict);
        b.ToTable(t => t.HasCheckConstraint("ck_attempt_snapshot_revision", "progress_revision >= 0")); CatalogMapping.Columns(b);
    }
}
public sealed class ResultEstimateConfiguration : IEntityTypeConfiguration<ResultEstimate>
{
    public void Configure(EntityTypeBuilder<ResultEstimate> b)
    {
        CatalogMapping.Base(b, "result_estimates"); b.Property(x => x.EstimationStatus).HasMaxLength(30); b.Property(x => x.EstimatedCefr).HasMaxLength(10); b.Property(x => x.MethodVersion).HasMaxLength(80);
        b.Property(x => x.EarnedPoints).HasPrecision(8, 2); b.Property(x => x.MaxPoints).HasPrecision(8, 2); b.Property(x => x.EstimatedScopeJson).HasColumnType("jsonb"); b.Property(x => x.EvidenceSummaryJson).HasColumnType("jsonb");
        b.HasOne<AssessmentAttempt>().WithMany().HasForeignKey(x => x.AttemptId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne<AssessmentResult>().WithMany().HasForeignKey(x => x.LegacyResultId).OnDelete(DeleteBehavior.Restrict);
        b.HasIndex(x => new { x.AttemptId, x.RevisionNumber }).IsUnique(); b.HasIndex(x => x.AttemptId).IsUnique().HasFilter("is_current");
        b.ToTable(t => { t.HasCheckConstraint("ck_estimate_status", "schema_version >= 2 AND revision_number > 0 AND estimation_status IN ('InsufficientEvidence','Provisional','Estimated')"); t.HasCheckConstraint("ck_estimate_cefr", "(estimated_cefr IS NULL OR estimated_cefr IN ('PreA1','A1','A2','B1','B2','C1','C2')) AND (estimation_status <> 'InsufficientEvidence' OR estimated_cefr IS NULL)"); t.HasCheckConstraint("ck_estimate_points", "(max_points IS NULL AND earned_points IS NULL) OR (max_points IS NOT NULL AND earned_points IS NOT NULL AND max_points > 0 AND earned_points BETWEEN 0 AND max_points)"); }); CatalogMapping.Columns(b);
    }
}
