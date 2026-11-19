using Helix.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Helix.Infrastructure.Persistence.Configurations;

public sealed class AiPracticeSessionConfiguration : IEntityTypeConfiguration<AiPracticeSession>
{
    public void Configure(EntityTypeBuilder<AiPracticeSession> builder)
    {
        builder.ToTable("ai_practice_sessions", t =>
        {
            t.HasCheckConstraint("ck_ai_practice_sessions_status", "status IN ('Active', 'Completed', 'Abandoned')");
            t.HasCheckConstraint("ck_ai_practice_sessions_overall_score", "overall_score IS NULL OR (overall_score BETWEEN 0 AND 100)");
        });

        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).HasColumnName("id");
        builder.Property(x => x.StudentId).HasColumnName("student_id");
        builder.Property(x => x.ScenarioId).HasColumnName("scenario_id").HasMaxLength(100).IsRequired();
        builder.Property(x => x.ScenarioTitle).HasColumnName("scenario_title").HasMaxLength(200).IsRequired();
        builder.Property(x => x.AiRole).HasColumnName("ai_role").HasMaxLength(100).IsRequired();
        builder.Property(x => x.CefrLevel).HasColumnName("cefr_level").HasMaxLength(10).IsRequired();
        builder.Property(x => x.TargetSkillName).HasColumnName("target_skill_name").HasMaxLength(100).IsRequired();
        builder.Property(x => x.Status).HasColumnName("status").HasMaxLength(20).IsRequired().HasDefaultValue("Active");
        builder.Property(x => x.CompletedAt).HasColumnName("completed_at");
        builder.Property(x => x.OverallScore).HasColumnName("overall_score");
        builder.Property(x => x.SummaryFeedbackJson).HasColumnName("summary_feedback_json").HasColumnType("jsonb");
        builder.Property(x => x.ObjectivesJson).HasColumnName("objectives_json").HasColumnType("jsonb");
        builder.Property(x => x.MaxUserTurns).HasColumnName("max_user_turns").HasDefaultValue(0);
        builder.Property(x => x.IsExtended).HasColumnName("is_extended").HasDefaultValue(false);
        builder.Property(x => x.CreatedAt).HasColumnName("created_at");
        builder.Property(x => x.UpdatedAt).HasColumnName("updated_at");

        builder.HasIndex(x => new { x.StudentId, x.Status });

        builder.HasOne(x => x.Student)
            .WithMany()
            .HasForeignKey(x => x.StudentId)
            .OnDelete(DeleteBehavior.Cascade);

        builder.HasMany(x => x.Turns)
            .WithOne(x => x.Session)
            .HasForeignKey(x => x.SessionId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}

public sealed class AiPracticeTurnConfiguration : IEntityTypeConfiguration<AiPracticeTurn>
{
    public void Configure(EntityTypeBuilder<AiPracticeTurn> builder)
    {
        builder.ToTable("ai_practice_turns");

        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).HasColumnName("id");
        builder.Property(x => x.SessionId).HasColumnName("session_id");
        builder.Property(x => x.Role).HasColumnName("role").HasMaxLength(20).IsRequired();
        builder.Property(x => x.Content).HasColumnName("content").IsRequired();
        builder.Property(x => x.AudioStorageKey).HasColumnName("audio_storage_key").HasMaxLength(500);
        builder.Property(x => x.FeedbackJson).HasColumnName("feedback_json").HasColumnType("jsonb");
        builder.Property(x => x.SuggestedRepliesJson).HasColumnName("suggested_replies_json").HasColumnType("jsonb");
        builder.Property(x => x.CreatedAt).HasColumnName("created_at");

        builder.HasIndex(x => x.SessionId);
    }
}
