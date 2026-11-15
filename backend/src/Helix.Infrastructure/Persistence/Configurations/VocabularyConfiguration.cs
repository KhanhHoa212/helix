using Helix.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Helix.Infrastructure.Persistence.Configurations;

public sealed class VocabStudySessionConfiguration : IEntityTypeConfiguration<VocabStudySession>
{
    public void Configure(EntityTypeBuilder<VocabStudySession> builder)
    {
        builder.ToTable("vocab_study_sessions", t =>
        {
            t.HasCheckConstraint("ck_vocab_study_sessions_lesson", "list_no BETWEEN 1 AND 23 AND lesson_no BETWEEN 1 AND 3");
            t.HasCheckConstraint("ck_vocab_study_sessions_time", "active_seconds >= 0 AND rewarded_minutes >= 0 AND paid_minutes BETWEEN 0 AND rewarded_minutes");
        });
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).HasColumnName("id").ValueGeneratedNever();
        builder.Property(x => x.StudentId).HasColumnName("student_id");
        builder.Property(x => x.ListNo).HasColumnName("list_no");
        builder.Property(x => x.LessonNo).HasColumnName("lesson_no");
        builder.Property(x => x.StudyDate).HasColumnName("study_date");
        builder.Property(x => x.ActiveSeconds).HasColumnName("active_seconds");
        builder.Property(x => x.RewardedMinutes).HasColumnName("rewarded_minutes");
        builder.Property(x => x.PaidMinutes).HasColumnName("paid_minutes");
        builder.Property(x => x.StartedAt).HasColumnName("started_at");
        builder.Property(x => x.LastActivityAt).HasColumnName("last_activity_at");
        builder.HasIndex(x => new { x.StudentId, x.StudyDate, x.ListNo, x.LessonNo })
            .HasDatabaseName("idx_vocab_study_sessions_student_day");
        builder.HasOne<User>().WithMany().HasForeignKey(x => x.StudentId).OnDelete(DeleteBehavior.Cascade);
    }
}

public sealed class VocabTestAttemptConfiguration : IEntityTypeConfiguration<VocabTestAttempt>
{
    public void Configure(EntityTypeBuilder<VocabTestAttempt> builder)
    {
        builder.ToTable("vocab_test_attempts", t =>
        {
            t.HasCheckConstraint("ck_vocab_test_attempts_lesson", "list_no BETWEEN 1 AND 23 AND lesson_no BETWEEN 1 AND 3");
            t.HasCheckConstraint("ck_vocab_test_attempts_score", "question_count > 0 AND correct_count BETWEEN 0 AND question_count AND coins >= 0");
        });
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).HasColumnName("id").ValueGeneratedNever();
        builder.Property(x => x.StudentId).HasColumnName("student_id");
        builder.Property(x => x.ListNo).HasColumnName("list_no");
        builder.Property(x => x.LessonNo).HasColumnName("lesson_no");
        builder.Property(x => x.StudyDate).HasColumnName("study_date");
        builder.Property(x => x.QuestionsJson).HasColumnName("questions_json").HasColumnType("jsonb");
        builder.Property(x => x.QuestionCount).HasColumnName("question_count");
        builder.Property(x => x.CorrectCount).HasColumnName("correct_count");
        builder.Property(x => x.Finished).HasColumnName("finished");
        builder.Property(x => x.Perfect).HasColumnName("perfect");
        builder.Property(x => x.Coins).HasColumnName("coins");
        builder.Property(x => x.Paid).HasColumnName("paid");
        builder.Property(x => x.StartedAt).HasColumnName("started_at");
        builder.Property(x => x.FinishedAt).HasColumnName("finished_at");
        builder.HasIndex(x => new { x.StudentId, x.StudyDate, x.ListNo, x.LessonNo })
            .HasDatabaseName("idx_vocab_test_attempts_student_day");
        builder.HasIndex(x => new { x.StudentId, x.ListNo, x.LessonNo, x.Finished })
            .HasDatabaseName("idx_vocab_test_attempts_student_lesson");
        builder.HasOne<User>().WithMany().HasForeignKey(x => x.StudentId).OnDelete(DeleteBehavior.Cascade);
    }
}

public sealed class VocabWordProgressConfiguration : IEntityTypeConfiguration<VocabWordProgress>
{
    public void Configure(EntityTypeBuilder<VocabWordProgress> builder)
    {
        builder.ToTable("vocab_word_progress", t =>
            t.HasCheckConstraint("ck_vocab_word_progress_counts", "correct_count >= 0 AND wrong_count >= 0 AND streak >= 0"));
        builder.HasKey(x => new { x.StudentId, x.WordKey });
        builder.Property(x => x.StudentId).HasColumnName("student_id");
        builder.Property(x => x.WordKey).HasColumnName("word_key").HasMaxLength(8);
        builder.Property(x => x.CorrectCount).HasColumnName("correct_count");
        builder.Property(x => x.WrongCount).HasColumnName("wrong_count");
        builder.Property(x => x.Streak).HasColumnName("streak");
        builder.Property(x => x.LastSeenAt).HasColumnName("last_seen_at");
        builder.HasOne<User>().WithMany().HasForeignKey(x => x.StudentId).OnDelete(DeleteBehavior.Cascade);
    }
}
