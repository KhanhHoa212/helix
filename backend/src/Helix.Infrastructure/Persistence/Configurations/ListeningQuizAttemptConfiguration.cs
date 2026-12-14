using Helix.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Helix.Infrastructure.Persistence.Configurations;

public sealed class ListeningQuizAttemptConfiguration : IEntityTypeConfiguration<ListeningQuizAttempt>
{
    public void Configure(EntityTypeBuilder<ListeningQuizAttempt> builder)
    {
        builder.ToTable("listening_quiz_attempts", t =>
        {
            t.HasCheckConstraint("ck_listening_quiz_attempts_counts",
                "first_try_correct >= 0 AND first_try_correct <= final_correct AND final_correct <= total_questions");
        });

        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).HasColumnName("id");
        builder.Property(x => x.StudentId).HasColumnName("student_id");
        builder.Property(x => x.VideoId).HasColumnName("video_id").HasMaxLength(11).IsRequired();
        builder.Property(x => x.QuizId).HasColumnName("quiz_id").HasMaxLength(64);
        builder.Property(x => x.TotalQuestions).HasColumnName("total_questions");
        builder.Property(x => x.FirstTryCorrect).HasColumnName("first_try_correct");
        builder.Property(x => x.FinalCorrect).HasColumnName("final_correct");
        builder.Property(x => x.AnswersJson).HasColumnName("answers_json").HasColumnType("jsonb").IsRequired();
        builder.Property(x => x.CreatedAt).HasColumnName("created_at");

        builder.HasIndex(x => new { x.StudentId, x.VideoId });
        // One row per quiz: a token sent twice (a retry, or a replayed request) never counts twice. Older rows have no id.
        builder.HasIndex(x => new { x.StudentId, x.QuizId })
            .IsUnique()
            .HasFilter("quiz_id IS NOT NULL");

        builder.HasOne(x => x.Student)
            .WithMany()
            .HasForeignKey(x => x.StudentId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}
