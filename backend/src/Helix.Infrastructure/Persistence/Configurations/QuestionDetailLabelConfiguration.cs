using Helix.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Helix.Infrastructure.Persistence.Configurations;

public sealed class QuestionDetailLabelConfiguration : IEntityTypeConfiguration<QuestionDetailLabel>
{
    public void Configure(EntityTypeBuilder<QuestionDetailLabel> builder)
    {
        builder.ToTable("question_detail_labels", table =>
        {
            table.HasCheckConstraint(
                "ck_question_detail_labels_label",
                "length(trim(label)) > 0 AND char_length(label) <= 60");
            table.HasCheckConstraint(
                "ck_question_detail_labels_key",
                "length(trim(label_key)) > 0 AND char_length(label_key) <= 60");
        });

        builder.HasKey(x => x.QuestionId);
        builder.Property(x => x.QuestionId).HasColumnName("question_id").ValueGeneratedNever();
        builder.Property(x => x.BankId).HasColumnName("bank_id").IsRequired();
        builder.Property(x => x.SkillAreaId).HasColumnName("skill_area_id").IsRequired();
        builder.Property(x => x.Label).HasColumnName("label").HasMaxLength(60).IsRequired();
        builder.Property(x => x.LabelKey).HasColumnName("label_key").HasMaxLength(60).IsRequired();
        builder.Property(x => x.CreatedAt).HasColumnName("created_at").IsRequired();
        // Last-write-wins metadata: intentionally no concurrency token so label edits do not conflict.
        builder.Property(x => x.UpdatedAt).HasColumnName("updated_at").IsRequired();
        builder.Property(x => x.UpdatedBy).HasColumnName("updated_by");

        builder.HasIndex(x => new { x.BankId, x.SkillAreaId, x.LabelKey })
            .HasDatabaseName("idx_question_detail_labels_bank_skill_key");

        builder.HasOne<Question>().WithMany().HasForeignKey(x => x.QuestionId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<QuestionBank>().WithMany().HasForeignKey(x => x.BankId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<SkillArea>().WithMany().HasForeignKey(x => x.SkillAreaId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<User>().WithMany().HasForeignKey(x => x.UpdatedBy).OnDelete(DeleteBehavior.Restrict);
    }
}

