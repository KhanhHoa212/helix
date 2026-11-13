using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Helix.Infrastructure.Persistence.Configurations;

public class AssignmentConfiguration : IEntityTypeConfiguration<Assignment>
{
    public void Configure(EntityTypeBuilder<Assignment> builder)
    {
        builder.ToTable("assignments", table =>
        {
            table.HasCheckConstraint("ck_assignments_status", "status IN ('draft', 'published', 'past_due', 'closed')");
            table.HasCheckConstraint("ck_assignments_max_score", "max_score >= 0");
            table.HasCheckConstraint("ck_assignments_late_penalty", "allow_late_submission = FALSE AND late_penalty_percent = 0");
            table.HasCheckConstraint("ck_assignments_max_resubmissions", "max_resubmission_count BETWEEN 0 AND 99");
            table.HasCheckConstraint("ck_assignments_resubmission_policy", "allow_resubmission = TRUE OR max_resubmission_count = 0");
            table.HasCheckConstraint("ck_assignments_max_submission_files", "max_submission_files BETWEEN 1 AND 5");
            table.HasCheckConstraint("ck_assignments_publication_schedule", "(scheduled_publish_at IS NULL AND scheduled_publish_by IS NULL AND scheduled_content_hash IS NULL) OR (status = 'draft' AND scheduled_publish_at IS NOT NULL AND scheduled_publish_by IS NOT NULL AND scheduled_content_hash IS NOT NULL)");
        });

        builder.HasKey(a => a.Id);
        builder.Property(a => a.Id)
            .HasColumnName("assignment_id")
            .UseIdentityAlwaysColumn();

        builder.Property(a => a.ClassId).HasColumnName("class_id").IsRequired();
        builder.Property(a => a.SessionId).HasColumnName("session_id").IsRequired(false);
        builder.Property(a => a.Title).HasColumnName("title").IsRequired().HasMaxLength(255);
        builder.Property(a => a.Instructions).HasColumnName("instructions");
        builder.Property(a => a.SkillAreaId).HasColumnName("skill_area_id").IsRequired();
        builder.Property(a => a.Deadline).HasColumnName("deadline").IsRequired();
        builder.Property(a => a.MaxScore)
            .HasColumnName("max_score")
            .HasPrecision(6, 2)
            .HasDefaultValue(100.00m);

        builder.Property(a => a.Status)
            .HasColumnName("status")
            .IsRequired()
            .HasMaxLength(20)
            .HasDefaultValue(AssignmentStatus.Draft)
            .HasConversion(
                v => ConvertToSnakeCase(v.ToString()),
                v => Enum.Parse<AssignmentStatus>(ConvertToPascalCase(v), true));

        builder.Property(a => a.AllowLateSubmission).HasColumnName("allow_late_submission").HasDefaultValue(false);
        builder.Property(a => a.LatePenaltyPercent)
            .HasColumnName("late_penalty_percent")
            .HasPrecision(5, 2)
            .HasDefaultValue(0.00m);

        builder.Property(a => a.AllowResubmission).HasColumnName("allow_resubmission").HasDefaultValue(false);
        builder.Property(a => a.MaxResubmissionCount).HasColumnName("max_resubmission_count").HasDefaultValue((short)0);
        builder.Property(a => a.MaxSubmissionFiles).HasColumnName("max_submission_files").HasDefaultValue((short)1);
        builder.Property(a => a.ShowScoreImmediately).HasColumnName("show_score_immediately").HasDefaultValue(true);
        builder.Property(a => a.ShowFeedbackImmediately).HasColumnName("show_feedback_immediately").HasDefaultValue(true);
        builder.Property(a => a.CreatedBy).HasColumnName("created_by").IsRequired();
        builder.Property(a => a.ScheduledPublishAt).HasColumnName("scheduled_publish_at");
        builder.Property(a => a.ScheduledPublishBy).HasColumnName("scheduled_publish_by");
        builder.Property(a => a.ScheduledContentHash).HasColumnName("scheduled_content_hash").HasMaxLength(64);
        builder.Property(a => a.ScheduleFailure).HasColumnName("schedule_failure").HasMaxLength(40);
        builder.HasIndex(a => a.ScheduledPublishAt).HasFilter("scheduled_publish_at IS NOT NULL");
        builder.HasOne<User>().WithMany().HasForeignKey(a => a.ScheduledPublishBy).OnDelete(DeleteBehavior.Restrict);
        builder.Property(a => a.IdempotencyKey)
            .HasColumnName("idempotency_key")
            .HasMaxLength(128);
        builder.Property(a => a.CreatedAt).HasColumnName("created_at").HasDefaultValueSql("CURRENT_TIMESTAMP");
        builder.Property(a => a.UpdatedAt)
            .HasColumnName("updated_at")
            .HasDefaultValueSql("CURRENT_TIMESTAMP")
            // The existing BEFORE UPDATE trigger owns the persisted version.
            // RETURNING must refresh the token before a handler returns its DTO.
            .ValueGeneratedOnAddOrUpdate()
            .IsConcurrencyToken();

        builder.HasIndex(a => new { a.ClassId, a.Status }).HasDatabaseName("idx_assignments_class_status");
        builder.HasIndex(a => new { a.ClassId, a.SessionId }).HasDatabaseName("idx_assignments_class_session");
        builder.HasIndex(a => new { a.ClassId, a.IdempotencyKey })
            .HasDatabaseName("idx_assignments_class_idempotency")
            .IsUnique()
            .HasFilter("idempotency_key IS NOT NULL");
        builder.HasIndex(a => a.Deadline).HasDatabaseName("idx_assignments_deadline");

        builder.HasOne(a => a.Class)
            .WithMany(c => c.Assignments)
            .HasForeignKey(a => a.ClassId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne(a => a.Session)
            .WithMany(s => s.Assignments)
            .HasForeignKey(a => a.SessionId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne(a => a.SkillArea)
            .WithMany(s => s.Assignments)
            .HasForeignKey(a => a.SkillAreaId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne(a => a.Creator)
            .WithMany()
            .HasForeignKey(a => a.CreatedBy)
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
