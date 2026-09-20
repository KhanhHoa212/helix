using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Helix.Infrastructure.Persistence.Configurations;

public class QuestionConfiguration : IEntityTypeConfiguration<Question>
{
    public void Configure(EntityTypeBuilder<Question> builder)
    {
        builder.ToTable("questions", table =>
        {
            table.HasCheckConstraint("ck_questions_type", "type IN ('single_choice', 'multiple_choice')");
            table.HasCheckConstraint("ck_questions_visibility", "visibility IN ('placement_only', 'class_only', 'public', 'private')");
            table.HasCheckConstraint("ck_questions_points", "points > 0");
        });

        builder.HasKey(q => q.Id);
        builder.Property(q => q.Id).HasColumnName("question_id").UseIdentityAlwaysColumn();
        builder.Property(q => q.BankId).HasColumnName("bank_id").IsRequired();
        builder.Property(q => q.SkillAreaId).HasColumnName("skill_area_id").IsRequired();
        builder.Property(q => q.Level)
            .HasColumnName("level")
            .IsRequired()
            .HasMaxLength(20)
            .HasConversion(
                v => ToSnake(v.ToString()),
                v => Enum.Parse<CourseLevel>(ToPascal(v), true));
        builder.Property(q => q.Type)
            .HasColumnName("type")
            .IsRequired()
            .HasMaxLength(20)
            .HasConversion(
                v => ToSnake(v.ToString()),
                v => Enum.Parse<QuestionType>(ToPascal(v), true));
        builder.Property(q => q.Content).HasColumnName("content").IsRequired();
        builder.Property(q => q.Points).HasColumnName("points").HasPrecision(6, 2).HasDefaultValue(1m);
        builder.Property(q => q.Visibility)
            .HasColumnName("visibility")
            .IsRequired()
            .HasMaxLength(20)
            .HasConversion(
                v => ToSnake(v.ToString()),
                v => Enum.Parse<QuestionVisibility>(ToPascal(v), true));
        builder.Property(q => q.AllowPracticeReuse).HasColumnName("allow_practice_reuse").HasDefaultValue(false);
        builder.Property(q => q.AudioStorageKey).HasColumnName("audio_storage_key").HasMaxLength(500);
        builder.Property(q => q.AudioTranscript).HasColumnName("audio_transcript");
        builder.Property(q => q.AllowedPlays).HasColumnName("allowed_plays").HasDefaultValue(0);
        builder.Property(q => q.CreatedBy).HasColumnName("created_by").IsRequired();
        builder.Property(q => q.IsActive).HasColumnName("is_active").HasDefaultValue(true);
        builder.Property(q => q.CreatedAt).HasColumnName("created_at").HasDefaultValueSql("CURRENT_TIMESTAMP");
        builder.Property(q => q.UpdatedAt).HasColumnName("updated_at").HasDefaultValueSql("CURRENT_TIMESTAMP").IsConcurrencyToken();

        builder.HasIndex(q => new { q.BankId, q.IsActive }).HasDatabaseName("idx_questions_bank_active");
        builder.HasIndex(q => new { q.SkillAreaId, q.Level }).HasDatabaseName("idx_questions_skill_level");

        builder.HasOne(q => q.Bank).WithMany(b => b.Questions).HasForeignKey(q => q.BankId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne(q => q.SkillArea).WithMany().HasForeignKey(q => q.SkillAreaId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne(q => q.Creator).WithMany().HasForeignKey(q => q.CreatedBy).OnDelete(DeleteBehavior.Restrict);
    }

    private static string ToSnake(string v) => string.Concat(v.Select((c, i) => i > 0 && char.IsUpper(c) ? "_" + char.ToLowerInvariant(c) : char.ToLowerInvariant(c).ToString()));
    private static string ToPascal(string v) => string.Concat(v.Split('_').Select(s => char.ToUpperInvariant(s[0]) + s[1..]));
}
