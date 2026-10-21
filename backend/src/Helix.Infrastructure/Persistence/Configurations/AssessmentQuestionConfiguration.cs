using Helix.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Helix.Infrastructure.Persistence.Configurations;

public class AssessmentQuestionConfiguration : IEntityTypeConfiguration<AssessmentQuestion>
{
    public void Configure(EntityTypeBuilder<AssessmentQuestion> builder)
    {
        builder.ToTable("assessment_questions", table =>
        {
            table.HasCheckConstraint("ck_assessment_questions_stage", "display_stage BETWEEN 1 AND 3");
        });

        builder.HasKey(aq => new { aq.AssessmentId, aq.QuestionId });
        builder.Property(aq => aq.AssessmentId).HasColumnName("assessment_id");
        builder.Property(aq => aq.QuestionId).HasColumnName("question_id");
        builder.Property(aq => aq.Order).HasColumnName("display_order").HasDefaultValue(0);
        builder.Property(aq => aq.PointsOverride).HasColumnName("points_override").HasPrecision(6, 2);
        builder.Property(aq => aq.Stage).HasColumnName("display_stage").HasDefaultValue((short)1);

        builder.HasOne(aq => aq.Assessment).WithMany(a => a.AssessmentQuestions).HasForeignKey(aq => aq.AssessmentId).OnDelete(DeleteBehavior.Cascade);
        builder.HasOne(aq => aq.Question).WithMany(q => q.AssessmentQuestions).HasForeignKey(aq => aq.QuestionId).OnDelete(DeleteBehavior.Restrict);
    }
}
