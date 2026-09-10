using Helix.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Helix.Infrastructure.Persistence.Configurations;

public class GradeConfiguration : IEntityTypeConfiguration<Grade>
{
    public void Configure(EntityTypeBuilder<Grade> builder)
    {
        builder.ToTable("grades");

        builder.HasKey(g => g.Id);
        builder.Property(g => g.Id)
            .HasColumnName("grade_id")
            .UseIdentityAlwaysColumn();

        builder.Property(g => g.SubmissionId).HasColumnName("submission_id").IsRequired();
        builder.Property(g => g.Score).HasColumnName("score").HasPrecision(6, 2).IsRequired();
        builder.Property(g => g.Feedback).HasColumnName("feedback").IsRequired();
        builder.Property(g => g.IsCurrent).HasColumnName("is_current").HasDefaultValue(true);
        builder.Property(g => g.ChangeReason).HasColumnName("change_reason").HasMaxLength(500);
        builder.Property(g => g.GradedBy).HasColumnName("graded_by").IsRequired();
        builder.Property(g => g.GradedAt).HasColumnName("graded_at").HasDefaultValueSql("CURRENT_TIMESTAMP");

        builder.HasIndex(g => new { g.SubmissionId, g.IsCurrent })
            .HasDatabaseName("idx_grades_submission_current");

        builder.HasIndex(g => g.SubmissionId)
            .IsUnique()
            .HasFilter("\"is_current\" = TRUE")
            .HasDatabaseName("uq_grades_one_current");

        builder.HasOne(g => g.Submission)
            .WithMany(s => s.Grades)
            .HasForeignKey(g => g.SubmissionId)
            .OnDelete(DeleteBehavior.Cascade);

        builder.HasOne(g => g.Grader)
            .WithMany()
            .HasForeignKey(g => g.GradedBy)
            .OnDelete(DeleteBehavior.Restrict);
    }
}
