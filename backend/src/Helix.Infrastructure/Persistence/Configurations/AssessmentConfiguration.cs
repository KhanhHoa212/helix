using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Helix.Infrastructure.Persistence.Configurations;

public class AssessmentConfiguration : IEntityTypeConfiguration<Assessment>
{
    public void Configure(EntityTypeBuilder<Assessment> builder)
    {
        builder.ToTable("assessments", table =>
        {
            table.HasCheckConstraint("ck_assessments_purpose", "purpose IN ('placement', 'class_test', 'practice')");
            table.HasCheckConstraint("ck_assessments_status", "status IN ('draft', 'published', 'archived')");
            table.HasCheckConstraint("ck_assessments_max_attempts", "max_attempts >= 1");
            table.HasCheckConstraint("ck_assessments_thresholds", "elementary_threshold >= 0 AND intermediate_threshold > elementary_threshold AND intermediate_threshold <= 100");
            table.HasCheckConstraint("ck_assessments_branch_threshold", "branch_threshold >= 0 AND branch_threshold <= 100");
        });

        builder.HasKey(a => a.Id);
        builder.Property(a => a.Id).HasColumnName("assessment_id").UseIdentityAlwaysColumn();
        builder.Property(a => a.Title).HasColumnName("title").IsRequired().HasMaxLength(255);
        builder.Property(a => a.Description).HasColumnName("description");
        builder.Property(a => a.Purpose)
            .HasColumnName("purpose").IsRequired().HasMaxLength(20)
            .HasConversion(v => ToSnake(v.ToString()), v => Enum.Parse<AssessmentPurpose>(ToPascal(v), true));
        builder.Property(a => a.Status)
            .HasColumnName("status").IsRequired().HasMaxLength(20)
            .HasConversion(v => ToSnake(v.ToString()), v => Enum.Parse<AssessmentStatus>(ToPascal(v), true));
        builder.Property(a => a.BankId).HasColumnName("bank_id").IsRequired();
        builder.Property(a => a.ClassId).HasColumnName("class_id");
        builder.Property(a => a.ProgramId).HasColumnName("program_id");
        builder.Property(a => a.TimeLimitMinutes).HasColumnName("time_limit_minutes").HasDefaultValue(60);
        builder.Property(a => a.MaxAttempts).HasColumnName("max_attempts").HasDefaultValue(1);
        builder.Property(a => a.PassingScore).HasColumnName("passing_score").HasPrecision(6, 2);
        builder.Property(a => a.ElementaryThreshold).HasColumnName("elementary_threshold").HasPrecision(5, 2).HasDefaultValue(40m);
        builder.Property(a => a.IntermediateThreshold).HasColumnName("intermediate_threshold").HasPrecision(5, 2).HasDefaultValue(70m);
        builder.Property(a => a.IsStaged).HasColumnName("is_staged").HasDefaultValue(false);
        builder.Property(a => a.BranchThreshold).HasColumnName("branch_threshold").HasPrecision(5, 2).HasDefaultValue(50m);
        builder.Property(a => a.Deadline).HasColumnName("deadline");
        builder.Property(a => a.RevealAnswersAfter).HasColumnName("reveal_answers_after");
        builder.Property(a => a.CreatedBy).HasColumnName("created_by").IsRequired();
        builder.Property(a => a.CreatedAt).HasColumnName("created_at").HasDefaultValueSql("CURRENT_TIMESTAMP");
        builder.Property(a => a.UpdatedAt).HasColumnName("updated_at").HasDefaultValueSql("CURRENT_TIMESTAMP").IsConcurrencyToken();

        builder.HasIndex(a => new { a.Purpose, a.Status }).HasDatabaseName("idx_assessments_purpose_status");
        builder.HasIndex(a => a.ClassId).HasDatabaseName("idx_assessments_class");

        builder.HasOne(a => a.Bank).WithMany(b => b.Assessments).HasForeignKey(a => a.BankId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne(a => a.Class).WithMany().HasForeignKey(a => a.ClassId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne(a => a.Program).WithMany().HasForeignKey(a => a.ProgramId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne(a => a.Creator).WithMany().HasForeignKey(a => a.CreatedBy).OnDelete(DeleteBehavior.Restrict);
    }

    private static string ToSnake(string v) => string.Concat(v.Select((c, i) => i > 0 && char.IsUpper(c) ? "_" + char.ToLowerInvariant(c) : char.ToLowerInvariant(c).ToString()));
    private static string ToPascal(string v) => string.Concat(v.Split('_').Select(s => char.ToUpperInvariant(s[0]) + s[1..]));
}
