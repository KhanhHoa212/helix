using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Helix.Infrastructure.Persistence.Configurations;

public class AssessmentAttemptConfiguration : IEntityTypeConfiguration<AssessmentAttempt>
{
    public void Configure(EntityTypeBuilder<AssessmentAttempt> builder)
    {
        builder.ToTable("assessment_attempts", table =>
        {
            table.HasCheckConstraint("ck_attempts_status", "status IN ('in_progress', 'submitted', 'graded', 'expired', 'cancelled')");
        });

        builder.HasKey(a => a.Id);
        builder.Property(a => a.Id).HasColumnName("attempt_id").UseIdentityAlwaysColumn();
        builder.Property(a => a.AssessmentId).HasColumnName("assessment_id").IsRequired();
        builder.Property(a => a.StudentId).HasColumnName("student_id").IsRequired();
        builder.Property(a => a.AttemptNumber).HasColumnName("attempt_number").HasDefaultValue((short)1);
        builder.Property(a => a.CurrentStage).HasColumnName("current_stage").HasDefaultValue((short)1);
        builder.Property(a => a.BranchStage).HasColumnName("branch_stage");
        builder.Property(a => a.Status)
            .HasColumnName("status").IsRequired().HasMaxLength(20)
            .HasConversion(v => ToSnake(v.ToString()), v => Enum.Parse<AttemptStatus>(ToPascal(v), true));
        builder.Property(a => a.StartedAt).HasColumnName("started_at").IsRequired();
        builder.Property(a => a.SubmittedAt).HasColumnName("submitted_at");
        builder.Property(a => a.TotalScore).HasColumnName("total_score").HasPrecision(8, 2).HasDefaultValue(0m);
        builder.Property(a => a.MaxScore).HasColumnName("max_score").HasPrecision(8, 2).HasDefaultValue(0m);
        builder.Property(a => a.Percent).HasColumnName("percent").HasPrecision(5, 2).HasDefaultValue(0m);
        builder.Property(a => a.CreatedAt).HasColumnName("created_at").HasDefaultValueSql("CURRENT_TIMESTAMP");
        builder.Property(a => a.UpdatedAt).HasColumnName("updated_at").HasDefaultValueSql("CURRENT_TIMESTAMP").IsConcurrencyToken();

        builder.HasIndex(a => new { a.AssessmentId, a.StudentId, a.AttemptNumber }).IsUnique().HasDatabaseName("uq_attempts_assessment_student_number");
        builder.HasIndex(a => new { a.StudentId, a.Status }).HasDatabaseName("idx_attempts_student_status");

        builder.HasOne(a => a.Assessment).WithMany(x => x.Attempts).HasForeignKey(a => a.AssessmentId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne(a => a.Student).WithMany().HasForeignKey(a => a.StudentId).OnDelete(DeleteBehavior.Restrict);
    }

    private static string ToSnake(string v) => string.Concat(v.Select((c, i) => i > 0 && char.IsUpper(c) ? "_" + char.ToLowerInvariant(c) : char.ToLowerInvariant(c).ToString()));
    private static string ToPascal(string v) => string.Concat(v.Split('_').Select(s => char.ToUpperInvariant(s[0]) + s[1..]));
}
