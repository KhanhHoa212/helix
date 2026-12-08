using Helix.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Helix.Infrastructure.Persistence.Configurations;

public sealed class PracticeDeckConfiguration : IEntityTypeConfiguration<PracticeDeck>
{
    public void Configure(EntityTypeBuilder<PracticeDeck> builder)
    {
        builder.ToTable("practice_decks", table =>
        {
            table.HasCheckConstraint(
                "ck_practice_decks_cefr",
                "cefr_level IN ('A1', 'A2', 'B1', 'B2', 'C1', 'C2')");
            table.HasCheckConstraint(
                "ck_practice_decks_source",
                "source IN ('System', 'AiGenerated')");
            table.HasCheckConstraint(
                "ck_practice_decks_grade_band",
                "grade_band IN ('Cap1', 'Cap2', 'Cap3')");
        });

        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).HasColumnName("deck_id");
        builder.Property(x => x.Slug).HasColumnName("slug").HasMaxLength(120).IsRequired();
        builder.Property(x => x.Title).HasColumnName("title").HasMaxLength(200).IsRequired();
        builder.Property(x => x.Description).HasColumnName("description").HasMaxLength(600).IsRequired();
        builder.Property(x => x.Category).HasColumnName("category").HasMaxLength(60).IsRequired();
        builder.Property(x => x.CefrLevel).HasColumnName("cefr_level").HasMaxLength(10).IsRequired();
        builder.Property(x => x.GradeBand).HasColumnName("grade_band").HasMaxLength(16).HasDefaultValue("Cap2").IsRequired();
        builder.Property(x => x.TopicTag).HasColumnName("topic_tag").HasMaxLength(80).IsRequired();
        builder.Property(x => x.EstimatedMinutes).HasColumnName("estimated_minutes").HasDefaultValue(3);
        builder.Property(x => x.SortOrder).HasColumnName("sort_order").HasDefaultValue(0);
        builder.Property(x => x.Source).HasColumnName("source").HasMaxLength(30).IsRequired();
        builder.Property(x => x.OwnerStudentId).HasColumnName("owner_student_id");
        builder.Property(x => x.IsPublished).HasColumnName("is_published").HasDefaultValue(true);
        builder.Property(x => x.CreatedAt).HasColumnName("created_at").IsRequired();
        builder.Property(x => x.UpdatedAt).HasColumnName("updated_at").IsRequired();

        builder.HasIndex(x => x.Slug).IsUnique().HasDatabaseName("idx_practice_decks_slug");
        builder.HasIndex(x => new { x.Source, x.OwnerStudentId, x.CefrLevel, x.IsPublished })
            .HasDatabaseName("idx_practice_decks_discovery");

        builder.HasOne(x => x.OwnerStudent)
            .WithMany()
            .HasForeignKey(x => x.OwnerStudentId)
            .OnDelete(DeleteBehavior.Restrict);
    }
}
