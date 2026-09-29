using Helix.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Helix.Infrastructure.Persistence.Configurations;

public class AssignmentExerciseConfiguration : IEntityTypeConfiguration<AssignmentExercise>
{
    public void Configure(EntityTypeBuilder<AssignmentExercise> builder)
    {
        builder.ToTable("assignment_exercises", table => table.HasCheckConstraint(
            "ck_assignment_exercises_status", "status IN ('queued','processing','review','failed','approved')"));
        builder.HasKey(e => e.Id);
        builder.Property(e => e.Id).HasColumnName("assignment_exercise_id").UseIdentityAlwaysColumn();
        builder.Property(e => e.AssignmentId).HasColumnName("assignment_id");
        builder.Property(e => e.SourceKey).HasColumnName("source_key").HasMaxLength(1000);
        builder.Property(e => e.SourceName).HasColumnName("source_name").HasMaxLength(255);
        builder.Property(e => e.SourceSha256).HasColumnName("source_sha256").HasMaxLength(64);
        builder.Property(e => e.Status).HasColumnName("status").HasMaxLength(20);
        builder.Property(e => e.Failure).HasColumnName("failure").HasMaxLength(1000);
        builder.Property(e => e.ProcessingStartedAt).HasColumnName("processing_started_at");
        builder.Property(e => e.PagesJson).HasColumnName("pages_json").HasColumnType("jsonb");
        builder.Property(e => e.DraftJson).HasColumnName("draft_json").HasColumnType("jsonb");
        builder.Property(e => e.QuestionImagesJson).HasColumnName("question_images_json").HasColumnType("jsonb");
        builder.Property(e => e.ApprovedAt).HasColumnName("approved_at");
        builder.Property(e => e.ApprovedBy).HasColumnName("approved_by");
        builder.Property(e => e.CreatedAt).HasColumnName("created_at");
        builder.Property(e => e.UpdatedAt).HasColumnName("updated_at").IsConcurrencyToken();
        builder.HasIndex(e => e.AssignmentId).IsUnique().HasDatabaseName("uq_assignment_exercises_assignment");
        builder.HasIndex(e => new { e.Status, e.CreatedAt }).HasDatabaseName("idx_assignment_exercises_queue");
        builder.HasOne(e => e.Assignment).WithOne(e => e.Exercise).HasForeignKey<AssignmentExercise>(e => e.AssignmentId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<User>().WithMany().HasForeignKey(e => e.ApprovedBy).OnDelete(DeleteBehavior.Restrict);
    }
}
