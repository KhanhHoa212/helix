using Helix.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Helix.Infrastructure.Persistence.Configurations;

public sealed class StudentListeningVideoConfiguration : IEntityTypeConfiguration<StudentListeningVideo>
{
    public void Configure(EntityTypeBuilder<StudentListeningVideo> builder)
    {
        builder.ToTable("student_listening_videos");

        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).HasColumnName("id");
        builder.Property(x => x.StudentId).HasColumnName("student_id");
        builder.Property(x => x.VideoId).HasColumnName("video_id").HasMaxLength(11).IsRequired();
        builder.Property(x => x.LastOpenedAt).HasColumnName("last_opened_at");

        builder.HasIndex(x => new { x.StudentId, x.VideoId }).IsUnique();

        builder.HasOne(x => x.Student)
            .WithMany()
            .HasForeignKey(x => x.StudentId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}
