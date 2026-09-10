using Helix.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Helix.Infrastructure.Persistence.Configurations;

public class GradeCommentConfiguration : IEntityTypeConfiguration<GradeComment>
{
    public void Configure(EntityTypeBuilder<GradeComment> builder)
    {
        builder.ToTable("grade_comments");

        builder.HasKey(c => c.Id);
        builder.Property(c => c.Id)
            .HasColumnName("comment_id")
            .UseIdentityAlwaysColumn();

        builder.Property(c => c.SubmissionId).HasColumnName("submission_id").IsRequired();
        builder.Property(c => c.UserId).HasColumnName("user_id").IsRequired();
        builder.Property(c => c.CommentText).HasColumnName("comment_text").IsRequired();
        builder.Property(c => c.CreatedAt).HasColumnName("created_at").HasDefaultValueSql("CURRENT_TIMESTAMP");

        builder.HasIndex(c => c.SubmissionId).HasDatabaseName("idx_gc_submission");

        builder.HasOne(c => c.Submission)
            .WithMany(s => s.Comments)
            .HasForeignKey(c => c.SubmissionId)
            .OnDelete(DeleteBehavior.Cascade);

        builder.HasOne(c => c.User)
            .WithMany()
            .HasForeignKey(c => c.UserId)
            .OnDelete(DeleteBehavior.Restrict);
    }
}
