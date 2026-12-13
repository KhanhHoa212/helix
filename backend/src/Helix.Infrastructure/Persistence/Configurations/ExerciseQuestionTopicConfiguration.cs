using Helix.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Helix.Infrastructure.Persistence.Configurations;

/// <summary>The learning topic of each question of a published class exercise (learning-profile slice 4.3).</summary>
public class ExerciseQuestionTopicConfiguration : IEntityTypeConfiguration<ExerciseQuestionTopic>
{
    public void Configure(EntityTypeBuilder<ExerciseQuestionTopic> builder)
    {
        builder.ToTable("exercise_question_topics", table =>
        {
            table.HasCheckConstraint("ck_exercise_question_topics_topic_code",
                "topic_code IS NULL OR topic_code ~ '^(grammar|vocab|reading)\\.[a-z0-9.-]+$'");
        });

        builder.HasKey(e => e.Id);
        builder.Property(e => e.Id).HasColumnName("id").UseIdentityAlwaysColumn();
        builder.Property(e => e.AssignmentId).HasColumnName("assignment_id").IsRequired();
        builder.Property(e => e.QuestionId).HasColumnName("question_id").IsRequired().HasMaxLength(64);
        builder.Property(e => e.QuestionHash).HasColumnName("question_hash").IsRequired().HasMaxLength(64);
        builder.Property(e => e.TopicCode).HasColumnName("topic_code").HasMaxLength(60);
        builder.Property(e => e.Model).HasColumnName("model").HasMaxLength(80);
        builder.Property(e => e.CheckedAt).HasColumnName("checked_at").IsRequired();

        builder.HasIndex(e => new { e.AssignmentId, e.QuestionId })
            .IsUnique()
            .HasDatabaseName("uq_exercise_question_topics_assignment_question");

        builder.HasOne(e => e.Assignment)
            .WithMany()
            .HasForeignKey(e => e.AssignmentId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}
