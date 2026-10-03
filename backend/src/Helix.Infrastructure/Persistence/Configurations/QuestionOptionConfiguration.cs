using Helix.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Helix.Infrastructure.Persistence.Configurations;

public class QuestionOptionConfiguration : IEntityTypeConfiguration<QuestionOption>
{
    public void Configure(EntityTypeBuilder<QuestionOption> builder)
    {
        builder.ToTable("question_options");

        builder.HasKey(o => o.Id);
        builder.Property(o => o.Id).HasColumnName("option_id").UseIdentityAlwaysColumn();
        builder.Property(o => o.QuestionId).HasColumnName("question_id").IsRequired();
        builder.Property(o => o.Content).HasColumnName("content").IsRequired();
        builder.Property(o => o.IsCorrect).HasColumnName("is_correct").HasDefaultValue(false);
        builder.Property(o => o.Order).HasColumnName("display_order").HasDefaultValue(0);
        builder.Property(o => o.CreatedAt).HasColumnName("created_at").HasDefaultValueSql("CURRENT_TIMESTAMP");
        builder.Property(o => o.UpdatedAt).HasColumnName("updated_at").HasDefaultValueSql("CURRENT_TIMESTAMP").IsConcurrencyToken();

        builder.HasIndex(o => o.QuestionId).HasDatabaseName("idx_question_options_question");

        builder.HasOne(o => o.Question).WithMany(q => q.Options).HasForeignKey(o => o.QuestionId).OnDelete(DeleteBehavior.Cascade);
    }
}
