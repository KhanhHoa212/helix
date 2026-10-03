using Helix.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Helix.Infrastructure.Persistence.Configurations;

public class AttemptAnswerConfiguration : IEntityTypeConfiguration<AttemptAnswer>
{
    public void Configure(EntityTypeBuilder<AttemptAnswer> builder)
    {
        builder.ToTable("attempt_answers");

        builder.HasKey(a => a.Id);
        builder.Property(a => a.Id).HasColumnName("answer_id").UseIdentityAlwaysColumn();
        builder.Property(a => a.AttemptId).HasColumnName("attempt_id").IsRequired();
        builder.Property(a => a.QuestionId).HasColumnName("question_id").IsRequired();
        builder.Property(a => a.SelectedOptionIds).HasColumnName("selected_option_ids").IsRequired().HasDefaultValue("[]");
        builder.Property(a => a.IsCorrect).HasColumnName("is_correct").HasDefaultValue(false);
        builder.Property(a => a.ScoreAwarded).HasColumnName("score_awarded").HasPrecision(6, 2).HasDefaultValue(0m);
        builder.Property(a => a.CreatedAt).HasColumnName("created_at").HasDefaultValueSql("CURRENT_TIMESTAMP");
        builder.Property(a => a.UpdatedAt).HasColumnName("updated_at").HasDefaultValueSql("CURRENT_TIMESTAMP").IsConcurrencyToken();

        builder.HasIndex(a => new { a.AttemptId, a.QuestionId }).IsUnique().HasDatabaseName("uq_attempt_answers_attempt_question");

        builder.HasOne(a => a.Attempt).WithMany(t => t.Answers).HasForeignKey(a => a.AttemptId).OnDelete(DeleteBehavior.Cascade);
        builder.HasOne(a => a.Question).WithMany().HasForeignKey(a => a.QuestionId).OnDelete(DeleteBehavior.Restrict);
    }
}
