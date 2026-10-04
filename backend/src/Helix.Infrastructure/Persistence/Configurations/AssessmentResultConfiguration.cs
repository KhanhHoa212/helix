using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Helix.Infrastructure.Persistence.Configurations;

public class AssessmentResultConfiguration : IEntityTypeConfiguration<AssessmentResult>
{
    public void Configure(EntityTypeBuilder<AssessmentResult> builder)
    {
        builder.ToTable("assessment_results");

        builder.HasKey(r => r.Id);
        builder.Property(r => r.Id).HasColumnName("result_id").UseIdentityAlwaysColumn();
        builder.Property(r => r.AttemptId).HasColumnName("attempt_id").IsRequired();
        builder.Property(r => r.AssessmentId).HasColumnName("assessment_id").IsRequired();
        builder.Property(r => r.StudentId).HasColumnName("student_id").IsRequired();
        builder.Property(r => r.TotalScore).HasColumnName("total_score").HasPrecision(8, 2);
        builder.Property(r => r.MaxScore).HasColumnName("max_score").HasPrecision(8, 2);
        builder.Property(r => r.Percent).HasColumnName("percent").HasPrecision(5, 2);
        builder.Property(r => r.SuggestedLevel)
            .HasColumnName("suggested_level").IsRequired().HasMaxLength(20)
            .HasConversion(v => ToSnake(v.ToString()), v => Enum.Parse<CourseLevel>(ToPascal(v), true));
        builder.Property(r => r.CefrLevel)
            .HasColumnName("cefr_level").IsRequired().HasMaxLength(10)
            .HasConversion(v => v.ToString().ToLowerInvariant(), v => Enum.Parse<CefrLevel>(v, true));
        builder.Property(r => r.SkillScores).HasColumnName("skill_scores").HasDefaultValue("{}");
        builder.Property(r => r.UsedForMatching).HasColumnName("used_for_matching").HasDefaultValue(false);
        builder.Property(r => r.CreatedAt).HasColumnName("created_at").HasDefaultValueSql("CURRENT_TIMESTAMP");
        builder.Property(r => r.UpdatedAt).HasColumnName("updated_at").HasDefaultValueSql("CURRENT_TIMESTAMP").IsConcurrencyToken();

        builder.HasIndex(r => r.AttemptId).IsUnique().HasDatabaseName("uq_assessment_results_attempt");
        builder.HasIndex(r => new { r.StudentId, r.UsedForMatching }).HasDatabaseName("idx_assessment_results_student_matching");

        builder.HasOne(r => r.Attempt).WithOne(t => t.Result).HasForeignKey<AssessmentResult>(r => r.AttemptId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne(r => r.Assessment).WithMany().HasForeignKey(r => r.AssessmentId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne(r => r.Student).WithMany().HasForeignKey(r => r.StudentId).OnDelete(DeleteBehavior.Restrict);
    }

    private static string ToSnake(string v) => string.Concat(v.Select((c, i) => i > 0 && char.IsUpper(c) ? "_" + char.ToLowerInvariant(c) : char.ToLowerInvariant(c).ToString()));
    private static string ToPascal(string v) => string.Concat(v.Split('_').Select(s => char.ToUpperInvariant(s[0]) + s[1..]));
}
