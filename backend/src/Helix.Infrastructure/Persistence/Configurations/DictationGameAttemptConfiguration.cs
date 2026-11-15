using Helix.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Helix.Infrastructure.Persistence.Configurations;

public sealed class DictationGameAttemptConfiguration : IEntityTypeConfiguration<DictationGameAttempt>
{
    public void Configure(EntityTypeBuilder<DictationGameAttempt> builder)
    {
        builder.ToTable("dictation_game_attempts", table =>
        {
            table.HasCheckConstraint(
                "ck_dictation_attempts_mode",
                "game_mode IN ('ListenAndType', 'MeaningRecall')");
            table.HasCheckConstraint(
                "ck_dictation_attempts_style",
                "play_style IN ('Challenge', 'Chill')");
            table.HasCheckConstraint(
                "ck_dictation_attempts_blank",
                "blank_strategy IN ('QuickFill', 'FullSentence')");
            table.HasCheckConstraint(
                "ck_dictation_attempts_metrics",
                "stars_earned BETWEEN 0 AND 3 AND accuracy_percent BETWEEN 0 AND 100 AND score_xp >= 0");
        });

        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).HasColumnName("attempt_id");
        builder.Property(x => x.StudentId).HasColumnName("student_id").IsRequired();
        builder.Property(x => x.DeckId).HasColumnName("deck_id").IsRequired();
        builder.Property(x => x.GameMode).HasColumnName("game_mode").HasMaxLength(30).IsRequired();
        builder.Property(x => x.PlayStyle).HasColumnName("play_style").HasMaxLength(20).IsRequired();
        builder.Property(x => x.BlankStrategy).HasColumnName("blank_strategy").HasMaxLength(20).IsRequired();
        builder.Property(x => x.TotalItems).HasColumnName("total_items").IsRequired();
        builder.Property(x => x.CorrectItems).HasColumnName("correct_items").IsRequired();
        builder.Property(x => x.AccuracyPercent).HasColumnName("accuracy_percent").IsRequired();
        builder.Property(x => x.ScoreXp).HasColumnName("score_xp").IsRequired();
        builder.Property(x => x.MaxCombo).HasColumnName("max_combo").IsRequired();
        builder.Property(x => x.StarsEarned).HasColumnName("stars_earned").IsRequired();
        builder.Property(x => x.RankGrade).HasColumnName("rank_grade").HasMaxLength(5).IsRequired();
        builder.Property(x => x.DurationSeconds).HasColumnName("duration_seconds").IsRequired();
        builder.Property(x => x.HintsUsedCount).HasColumnName("hints_used_count").IsRequired();
        builder.Property(x => x.HeartsRemaining).HasColumnName("hearts_remaining").IsRequired();
        builder.Property(x => x.IsCompleted).HasColumnName("is_completed").HasDefaultValue(true);
        builder.Property(x => x.ItemResultsJson).HasColumnName("item_results_json").HasColumnType("jsonb");
        builder.Property(x => x.CompletedAt).HasColumnName("completed_at").IsRequired();
        builder.Property(x => x.CreatedAt).HasColumnName("created_at").IsRequired();
        builder.Property(x => x.UpdatedAt).HasColumnName("updated_at").IsRequired();

        builder.HasIndex(x => new { x.StudentId, x.DeckId, x.GameMode })
            .HasDatabaseName("idx_dictation_attempts_student_deck_mode");
        builder.HasIndex(x => new { x.StudentId, x.CompletedAt })
            .HasDatabaseName("idx_dictation_attempts_student_completed");

        builder.HasOne(x => x.Student)
            .WithMany()
            .HasForeignKey(x => x.StudentId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne(x => x.Deck)
            .WithMany(d => d.Attempts)
            .HasForeignKey(x => x.DeckId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}
