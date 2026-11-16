using Helix.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Helix.Infrastructure.Persistence.Configurations;

public sealed class ShadowingAttemptConfiguration : IEntityTypeConfiguration<ShadowingAttempt>
{
    public void Configure(EntityTypeBuilder<ShadowingAttempt> builder)
    {
        builder.ToTable("shadowing_attempts", t =>
        {
            t.HasCheckConstraint("ck_shadowing_attempts_overall_score", "overall_score BETWEEN 0 AND 100");
            t.HasCheckConstraint("ck_shadowing_attempts_completeness_score", "completeness_score BETWEEN 0 AND 100");
        });

        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).HasColumnName("id");
        builder.Property(x => x.StudentId).HasColumnName("student_id");
        builder.Property(x => x.LessonId).HasColumnName("lesson_id").HasMaxLength(100).IsRequired();
        builder.Property(x => x.SegmentId).HasColumnName("segment_id").HasMaxLength(100).IsRequired();
        builder.Property(x => x.AttemptNumber).HasColumnName("attempt_number");
        builder.Property(x => x.OverallScore).HasColumnName("overall_score");
        builder.Property(x => x.CompletenessScore).HasColumnName("completeness_score");
        builder.Property(x => x.Passed).HasColumnName("passed");
        builder.Property(x => x.CreatedAt).HasColumnName("created_at");

        builder.HasIndex(x => new { x.StudentId, x.LessonId });

        builder.HasOne(x => x.Student)
            .WithMany()
            .HasForeignKey(x => x.StudentId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}
