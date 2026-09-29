using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Helix.Infrastructure.Persistence.Configurations;

public class SubmissionConfiguration : IEntityTypeConfiguration<Submission>
{
    public void Configure(EntityTypeBuilder<Submission> builder)
    {
        builder.ToTable("submissions", table =>
        {
            table.HasCheckConstraint("ck_submissions_attempt_number", "attempt_number >= 1");
            table.HasCheckConstraint("ck_submissions_status", "status IN ('not_submitted', 'submitted', 'late', 'graded', 'returned')");
        });

        builder.HasKey(s => s.Id);
        builder.Property(s => s.Id)
            .HasColumnName("submission_id")
            .UseIdentityAlwaysColumn();

        builder.Property(s => s.AssignmentId).HasColumnName("assignment_id").IsRequired();
        builder.Property(s => s.StudentId).HasColumnName("student_id").IsRequired();
        builder.Property(s => s.AttemptNumber).HasColumnName("attempt_number").HasDefaultValue((short)1);
        builder.Property(s => s.IdempotencyKey).HasColumnName("idempotency_key");
        builder.Property(s => s.RequestFingerprint).HasColumnName("request_fingerprint").HasMaxLength(64);
        builder.Property(s => s.TextResponse).HasColumnName("text_response");
        builder.Property(s => s.ExerciseAnswersJson).HasColumnName("exercise_answers_json").HasColumnType("jsonb");
        builder.Property(s => s.ExerciseSuggestedScore).HasColumnName("exercise_suggested_score").HasPrecision(6, 2);
        builder.Property(s => s.SubmittedAt).HasColumnName("submitted_at");
        builder.Property(s => s.Status)
            .HasColumnName("status")
            .IsRequired()
            .HasMaxLength(20)
            .HasDefaultValue(SubmissionStatus.NotSubmitted)
            .HasConversion(
                v => ConvertToSnakeCase(v.ToString()),
                v => Enum.Parse<SubmissionStatus>(ConvertToPascalCase(v), true));

        builder.Property(s => s.CreatedAt).HasColumnName("created_at").HasDefaultValueSql("CURRENT_TIMESTAMP");
        builder.Property(s => s.UpdatedAt)
            .HasColumnName("updated_at")
            .HasDefaultValueSql("CURRENT_TIMESTAMP")
            .IsConcurrencyToken();

        builder.HasIndex(s => new { s.AssignmentId, s.StudentId, s.AttemptNumber })
            .IsUnique()
            .HasDatabaseName("uq_submission_attempt");

        builder.HasIndex(s => new { s.AssignmentId, s.StudentId, s.IdempotencyKey })
            .IsUnique()
            .HasDatabaseName("uq_submission_idempotency");

        builder.HasIndex(s => new { s.AssignmentId, s.Status }).HasDatabaseName("idx_submissions_assignment_status");
        builder.HasIndex(s => s.StudentId).HasDatabaseName("idx_submissions_student");

        builder.HasOne(s => s.Assignment)
            .WithMany(a => a.Submissions)
            .HasForeignKey(s => s.AssignmentId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne(s => s.Student)
            .WithMany(u => u.Submissions)
            .HasForeignKey(s => s.StudentId)
            .OnDelete(DeleteBehavior.Restrict);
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
