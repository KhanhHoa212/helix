using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Helix.Infrastructure.Persistence.Configurations;

public class QuestionBankConfiguration : IEntityTypeConfiguration<QuestionBank>
{
    public void Configure(EntityTypeBuilder<QuestionBank> builder)
    {
        builder.ToTable("question_banks", table =>
        {
            table.HasCheckConstraint("ck_question_banks_type", "type IN ('placement', 'class', 'practice')");
        });

        builder.HasKey(b => b.Id);
        builder.Property(b => b.Id).HasColumnName("bank_id").UseIdentityAlwaysColumn();
        builder.Property(b => b.Name).HasColumnName("name").IsRequired().HasMaxLength(255);
        builder.Property(b => b.Type)
            .HasColumnName("type")
            .IsRequired()
            .HasMaxLength(20)
            .HasConversion(
                v => ToSnake(v.ToString()),
                v => Enum.Parse<BankType>(ToPascal(v), true));
        builder.Property(b => b.OwnerId).HasColumnName("owner_id").IsRequired();
        builder.Property(b => b.ClassId).HasColumnName("class_id");
        builder.Property(b => b.ProgramId).HasColumnName("program_id");
        builder.Property(b => b.IsLocked).HasColumnName("is_locked").HasDefaultValue(false);
        builder.Property(b => b.CreatedAt).HasColumnName("created_at").HasDefaultValueSql("CURRENT_TIMESTAMP");
        builder.Property(b => b.UpdatedAt).HasColumnName("updated_at").HasDefaultValueSql("CURRENT_TIMESTAMP").IsConcurrencyToken();

        builder.HasIndex(b => new { b.Type, b.OwnerId }).HasDatabaseName("idx_question_banks_type_owner");

        builder.HasOne(b => b.Owner).WithMany().HasForeignKey(b => b.OwnerId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne(b => b.Class).WithMany().HasForeignKey(b => b.ClassId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne(b => b.Program).WithMany().HasForeignKey(b => b.ProgramId).OnDelete(DeleteBehavior.Restrict);
    }

    private static string ToSnake(string v) => string.Concat(v.Select((c, i) => i > 0 && char.IsUpper(c) ? "_" + char.ToLowerInvariant(c) : char.ToLowerInvariant(c).ToString()));
    private static string ToPascal(string v) => string.Concat(v.Split('_').Select(s => char.ToUpperInvariant(s[0]) + s[1..]));
}
