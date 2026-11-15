using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Helix.Infrastructure.Persistence.Configurations;

public class ExerciseQuestionFeedbackConfiguration : IEntityTypeConfiguration<ExerciseQuestionFeedback>
{
    public void Configure(EntityTypeBuilder<ExerciseQuestionFeedback> builder)
    {
        builder.ToTable("exercise_question_feedbacks", table =>
        {
            table.HasCheckConstraint(
                "ck_exercise_question_feedbacks_status",
                "status IN ('pending', 'approved', 'rejected', 'needs_review')");
            table.HasCheckConstraint(
                "ck_exercise_question_feedbacks_source",
                "source IN ('ai', 'mentor')");
        });

        builder.HasKey(e => e.Id);
        builder.Property(e => e.Id)
            .HasColumnName("feedback_id")
            .UseIdentityAlwaysColumn();

        builder.Property(e => e.AssignmentId)
            .HasColumnName("assignment_id")
            .IsRequired();

        builder.Property(e => e.QuestionId)
            .HasColumnName("question_id")
            .IsRequired()
            .HasMaxLength(64);

        builder.Property(e => e.QuestionHash)
            .HasColumnName("question_hash")
            .IsRequired()
            .HasMaxLength(64);

        builder.Property(e => e.AiContentJson)
            .HasColumnName("ai_content_json")
            .HasColumnType("jsonb");

        builder.Property(e => e.MentorContentJson)
            .HasColumnName("mentor_content_json")
            .HasColumnType("jsonb");

        builder.Property(e => e.Status)
            .HasColumnName("status")
            .IsRequired()
            .HasMaxLength(20)
            .HasDefaultValue(QuestionFeedbackStatus.Pending)
            .HasConversion(
                v => ConvertToSnakeCase(v.ToString()),
                v => Enum.Parse<QuestionFeedbackStatus>(ConvertToPascalCase(v), true));

        builder.Property(e => e.Source)
            .HasColumnName("source")
            .IsRequired()
            .HasMaxLength(20)
            .HasDefaultValue("ai");

        builder.Property(e => e.AiModel)
            .HasColumnName("ai_model")
            .HasMaxLength(100);

        builder.Property(e => e.GenerationAttempt)
            .HasColumnName("generation_attempt")
            .HasDefaultValue((short)1);

        builder.Property(e => e.ApprovedBy)
            .HasColumnName("approved_by");

        builder.Property(e => e.ApprovedAt)
            .HasColumnName("approved_at");

        builder.Property(e => e.RejectionReason)
            .HasColumnName("rejection_reason");

        builder.Property(e => e.CreatedAt)
            .HasColumnName("created_at")
            .HasDefaultValueSql("CURRENT_TIMESTAMP");

        builder.Property(e => e.UpdatedAt)
            .HasColumnName("updated_at")
            .HasDefaultValueSql("CURRENT_TIMESTAMP")
            .IsConcurrencyToken();

        builder.HasIndex(e => new { e.AssignmentId, e.QuestionId })
            .IsUnique()
            .HasDatabaseName("uq_exercise_question_feedbacks_assignment_question");

        builder.HasIndex(e => e.AssignmentId)
            .HasDatabaseName("idx_exercise_question_feedbacks_assignment");

        builder.HasIndex(e => new { e.AssignmentId, e.Status })
            .HasDatabaseName("idx_exercise_question_feedbacks_assignment_status");

        builder.HasOne(e => e.Assignment)
            .WithMany(a => a.QuestionFeedbacks)
            .HasForeignKey(e => e.AssignmentId)
            .OnDelete(DeleteBehavior.Cascade);

        builder.HasOne(e => e.Approver)
            .WithMany()
            .HasForeignKey(e => e.ApprovedBy)
            .OnDelete(DeleteBehavior.SetNull);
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

