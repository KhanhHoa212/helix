using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Helix.Infrastructure.Persistence.Configurations;

public class ExerciseQuestionFeedbackVersionConfiguration : IEntityTypeConfiguration<ExerciseQuestionFeedbackVersion>
{
    public void Configure(EntityTypeBuilder<ExerciseQuestionFeedbackVersion> builder)
    {
        builder.ToTable("exercise_question_feedback_versions", table =>
        {
            table.HasCheckConstraint(
                "ck_exercise_question_feedback_versions_change_type",
                "change_type IN ('ai_generated', 'mentor_edited', 'approved', 'rejected', 'regenerated', 'needs_review')");
            table.HasCheckConstraint(
                "ck_exercise_question_feedback_versions_version_number",
                "version_number >= 1");
        });

        builder.HasKey(v => v.Id);
        builder.Property(v => v.Id)
            .HasColumnName("version_id")
            .UseIdentityAlwaysColumn();

        builder.Property(v => v.FeedbackId)
            .HasColumnName("feedback_id")
            .IsRequired();

        builder.Property(v => v.VersionNumber)
            .HasColumnName("version_number")
            .IsRequired();

        builder.Property(v => v.ContentJson)
            .HasColumnName("content_json")
            .HasColumnType("jsonb")
            .IsRequired();

        builder.Property(v => v.StatusSnapshot)
            .HasColumnName("status_snapshot")
            .IsRequired()
            .HasMaxLength(20);

        builder.Property(v => v.SourceSnapshot)
            .HasColumnName("source_snapshot")
            .IsRequired()
            .HasMaxLength(20);

        builder.Property(v => v.ChangedBy)
            .HasColumnName("changed_by")
            .IsRequired();

        builder.Property(v => v.ChangeType)
            .HasColumnName("change_type")
            .IsRequired()
            .HasMaxLength(30)
            .HasConversion(
                v => ConvertToSnakeCase(v.ToString()),
                v => Enum.Parse<FeedbackChangeType>(ConvertToPascalCase(v), true));

        builder.Property(v => v.ChangeNote)
            .HasColumnName("change_note");

        builder.Property(v => v.CreatedAt)
            .HasColumnName("created_at")
            .HasDefaultValueSql("CURRENT_TIMESTAMP");

        builder.HasIndex(v => v.FeedbackId)
            .HasDatabaseName("idx_eqfv_feedback_id");

        builder.HasIndex(v => new { v.FeedbackId, v.VersionNumber })
            .IsUnique()
            .HasDatabaseName("uq_eqfv_feedback_version");

        builder.HasOne(v => v.Feedback)
            .WithMany(f => f.Versions)
            .HasForeignKey(v => v.FeedbackId)
            .OnDelete(DeleteBehavior.Cascade);

        builder.HasOne(v => v.Changer)
            .WithMany()
            .HasForeignKey(v => v.ChangedBy)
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

