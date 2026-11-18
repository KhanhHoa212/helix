using Helix.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Helix.Infrastructure.Persistence.Configurations;

public sealed class ListeningQuestionReportConfiguration : IEntityTypeConfiguration<ListeningQuestionReport>
{
    public void Configure(EntityTypeBuilder<ListeningQuestionReport> builder)
    {
        builder.ToTable("listening_question_reports");

        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).HasColumnName("id");
        builder.Property(x => x.QuizId).HasColumnName("quiz_id");
        builder.Property(x => x.QuestionId).HasColumnName("question_id").HasMaxLength(10).IsRequired();
        builder.Property(x => x.StudentId).HasColumnName("student_id");
        builder.Property(x => x.Reason).HasColumnName("reason").HasMaxLength(20).IsRequired();
        builder.Property(x => x.CreatedAt).HasColumnName("created_at");

        // One report per student per question, so one student cannot hide a question alone.
        builder.HasIndex(x => new { x.QuizId, x.QuestionId, x.StudentId }).IsUnique();

        builder.HasOne(x => x.Quiz)
            .WithMany()
            .HasForeignKey(x => x.QuizId)
            .OnDelete(DeleteBehavior.Cascade);

        builder.HasOne(x => x.Student)
            .WithMany()
            .HasForeignKey(x => x.StudentId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}
