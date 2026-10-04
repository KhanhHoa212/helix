using Helix.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Helix.Infrastructure.Persistence.Configurations;

public class ExerciseTemplateConfiguration : IEntityTypeConfiguration<ExerciseTemplate>
{
    public void Configure(EntityTypeBuilder<ExerciseTemplate> builder)
    {
        builder.ToTable("exercise_templates");

        builder.HasKey(t => t.Id);

        builder.Property(t => t.Id).HasColumnName("id");
        builder.Property(t => t.OwnerId).HasColumnName("owner_id").IsRequired();
        builder.Property(t => t.Title).HasColumnName("title").HasMaxLength(255).IsRequired();
        builder.Property(t => t.SkillAreaId).HasColumnName("skill_area_id").IsRequired();
        builder.Property(t => t.SchemaVersion).HasColumnName("schema_version").HasDefaultValue(1);
        builder.Property(t => t.DraftJson).HasColumnName("draft_json").HasColumnType("text");
        builder.Property(t => t.PagesJson).HasColumnName("pages_json").HasColumnType("text");
        builder.Property(t => t.QuestionImagesJson).HasColumnName("question_images_json").HasColumnType("text");
        builder.Property(t => t.SourceKey).HasColumnName("source_key").HasMaxLength(500);
        builder.Property(t => t.SourceName).HasColumnName("source_name").HasMaxLength(255);
        builder.Property(t => t.SourceSha256).HasColumnName("source_sha256").HasMaxLength(64);
        builder.Property(t => t.Status).HasColumnName("status").HasMaxLength(50).HasDefaultValue("draft");
        builder.Property(t => t.Failure).HasColumnName("failure").HasColumnType("text");
        builder.Property(t => t.ProcessingStartedAt).HasColumnName("processing_started_at").HasColumnType("timestamp with time zone");
        builder.Property(t => t.CreatedAt).HasColumnName("created_at").HasColumnType("timestamp with time zone");
        builder.Property(t => t.UpdatedAt).HasColumnName("updated_at").HasColumnType("timestamp with time zone").IsConcurrencyToken();

        builder.HasIndex(t => t.OwnerId).HasDatabaseName("idx_exercise_templates_owner");

        builder.HasOne(t => t.Owner)
            .WithMany()
            .HasForeignKey(t => t.OwnerId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne(t => t.SkillArea)
            .WithMany()
            .HasForeignKey(t => t.SkillAreaId)
            .OnDelete(DeleteBehavior.Restrict);
    }
}
