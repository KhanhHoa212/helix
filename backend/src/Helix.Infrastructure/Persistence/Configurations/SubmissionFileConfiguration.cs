using Helix.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Helix.Infrastructure.Persistence.Configurations;

public class SubmissionFileConfiguration : IEntityTypeConfiguration<SubmissionFile>
{
    public void Configure(EntityTypeBuilder<SubmissionFile> builder)
    {
        builder.ToTable("submission_files", table =>
        {
            table.HasCheckConstraint("ck_submission_files_file_size", "file_size IS NULL OR file_size >= 0");
        });

        builder.HasKey(f => f.Id);
        builder.Property(f => f.Id)
            .HasColumnName("file_id")
            .UseIdentityAlwaysColumn();

        builder.Property(f => f.SubmissionId).HasColumnName("submission_id").IsRequired();
        builder.Property(f => f.FileName).HasColumnName("file_name").IsRequired().HasMaxLength(255);
        builder.Property(f => f.FileUrl).HasColumnName("file_url").IsRequired().HasMaxLength(500);
        builder.Property(f => f.FileSize).HasColumnName("file_size");

        builder.HasOne(f => f.Submission)
            .WithMany(s => s.Files)
            .HasForeignKey(f => f.SubmissionId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}
