using Helix.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Helix.Infrastructure.Persistence.Configurations;

public class ExerciseResponseDraftConfiguration : IEntityTypeConfiguration<ExerciseResponseDraft>
{
    public void Configure(EntityTypeBuilder<ExerciseResponseDraft> builder)
    {
        builder.ToTable("exercise_response_drafts");
        builder.HasKey(e => e.Id);
        builder.Property(e => e.Id).HasColumnName("exercise_response_draft_id").UseIdentityAlwaysColumn();
        builder.Property(e => e.AssignmentId).HasColumnName("assignment_id");
        builder.Property(e => e.StudentId).HasColumnName("student_id");
        builder.Property(e => e.AnswersJson).HasColumnName("answers_json").HasColumnType("jsonb");
        builder.Property(e => e.CreatedAt).HasColumnName("created_at");
        builder.Property(e => e.UpdatedAt).HasColumnName("updated_at").IsConcurrencyToken();
        builder.HasIndex(e => new { e.AssignmentId, e.StudentId }).IsUnique().HasDatabaseName("uq_exercise_response_draft_student");
        builder.HasOne<Assignment>().WithMany().HasForeignKey(e => e.AssignmentId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<User>().WithMany().HasForeignKey(e => e.StudentId).OnDelete(DeleteBehavior.Restrict);
    }
}
