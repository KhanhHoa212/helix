using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Helix.Infrastructure.Persistence.Configurations;

public class SubmissionAiFeedbackConfiguration : IEntityTypeConfiguration<SubmissionAiFeedback>
{
    public void Configure(EntityTypeBuilder<SubmissionAiFeedback> builder)
    {
        builder.ToTable("submission_ai_feedbacks", table =>
        {
            table.HasCheckConstraint(
                "ck_submission_ai_feedbacks_generation_status",
                "generation_status IN ('pending', 'processing', 'generated', 'failed')");
            table.HasCheckConstraint(
                "ck_submission_ai_feedbacks_attempt_count",
                "attempt_count >= 0");
            table.HasCheckConstraint(
                "ck_submission_ai_feedbacks_review_status",
                "review_status IN ('pending', 'approved')");
            // An approval always records who approved it and when.
            table.HasCheckConstraint(
                "ck_submission_ai_feedbacks_review_audit",
                "review_status <> 'approved' OR (reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL)");
            table.HasCheckConstraint(
                "ck_submission_ai_feedbacks_feedback_language",
                "feedback_language IS NULL OR feedback_language IN ('vi', 'en')");
        });

        builder.HasKey(f => f.Id);
        builder.Property(f => f.Id)
            .HasColumnName("ai_feedback_id")
            .UseIdentityAlwaysColumn();

        builder.Property(f => f.SubmissionId)
            .HasColumnName("submission_id")
            .IsRequired();

        builder.Property(f => f.SuggestedScore)
            .HasColumnName("suggested_score")
            .HasPrecision(6, 2);

        builder.Property(f => f.OverallFeedback)
            .HasColumnName("overall_feedback");

        builder.Property(f => f.PerQuestionJson)
            .HasColumnName("per_question_json")
            .HasColumnType("jsonb");

        builder.Property(f => f.AiModel)
            .HasColumnName("ai_model")
            .HasMaxLength(100);

        builder.Property(f => f.GenerationStatus)
            .HasColumnName("generation_status")
            .IsRequired()
            .HasMaxLength(20)
            .HasDefaultValue(AiFeedbackGenerationStatus.Pending)
            .HasConversion(
                v => ConvertToSnakeCase(v.ToString()),
                v => Enum.Parse<AiFeedbackGenerationStatus>(ConvertToPascalCase(v), true));

        builder.Property(f => f.ClaimedAt)
            .HasColumnName("claimed_at");

        builder.Property(f => f.ClaimedBy)
            .HasColumnName("claimed_by")
            .HasMaxLength(128);

        builder.Property(f => f.FailureReason)
            .HasColumnName("failure_reason");

        builder.Property(f => f.AttemptCount)
            .HasColumnName("attempt_count")
            .HasDefaultValue(0)
            .IsRequired();

        builder.Property(f => f.NextAttemptAt)
            .HasColumnName("next_attempt_at");

        builder.Property(f => f.GeneratedAt)
            .HasColumnName("generated_at");

        builder.Property(f => f.Language)
            .HasColumnName("feedback_language")
            .HasMaxLength(2);

        builder.Property(f => f.ReviewStatus)
            .HasColumnName("review_status")
            .IsRequired()
            .HasMaxLength(20)
            .HasDefaultValue(AiFeedbackReviewStatus.Pending)
            .HasSentinel(AiFeedbackReviewStatus.Pending)
            .HasConversion(
                v => ConvertToSnakeCase(v.ToString()),
                v => Enum.Parse<AiFeedbackReviewStatus>(ConvertToPascalCase(v), true));

        builder.Property(f => f.ReviewedBy)
            .HasColumnName("reviewed_by");

        builder.Property(f => f.ReviewedAt)
            .HasColumnName("reviewed_at");

        builder.Property(f => f.ReleasedOverallFeedback)
            .HasColumnName("released_overall_feedback");

        builder.Property(f => f.ReleasedPerQuestionJson)
            .HasColumnName("released_per_question_json")
            .HasColumnType("jsonb");

        builder.HasOne(f => f.Reviewer)
            .WithMany()
            .HasForeignKey(f => f.ReviewedBy)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasIndex(f => f.ReviewedBy)
            .HasDatabaseName("idx_submission_ai_feedbacks_reviewed_by");

        builder.Property(f => f.CreatedAt)
            .HasColumnName("created_at")
            .HasDefaultValueSql("CURRENT_TIMESTAMP");

        builder.Property(f => f.UpdatedAt)
            .HasColumnName("updated_at")
            .HasDefaultValueSql("CURRENT_TIMESTAMP")
            .IsConcurrencyToken();

        builder.HasIndex(f => f.SubmissionId)
            .IsUnique()
            .HasDatabaseName("uq_submission_ai_feedbacks_submission");

        builder.HasIndex(f => new { f.GenerationStatus, f.ClaimedAt })
            .HasDatabaseName("idx_submission_ai_feedbacks_claim");

        builder.HasIndex(f => new { f.GenerationStatus, f.NextAttemptAt, f.CreatedAt })
            .HasDatabaseName("idx_submission_ai_feedbacks_retry");

        builder.HasOne(f => f.Submission)
            .WithOne(s => s.AiFeedback)
            .HasForeignKey<SubmissionAiFeedback>(f => f.SubmissionId)
            .OnDelete(DeleteBehavior.Cascade);
    }

    private static string ConvertToSnakeCase(string value)
    {
        return string.Concat(value.Select((c, i) =>
            i > 0 && char.IsUpper(c) ? "_" + char.ToLowerInvariant(c) : char.ToLowerInvariant(c).ToString()));
    }

    private static string ConvertToPascalCase(string value)
    {
        return string.Concat(value.Split('_').Select(s =>
            char.ToUpperInvariant(s[0]) + s[1..]));
    }
}

