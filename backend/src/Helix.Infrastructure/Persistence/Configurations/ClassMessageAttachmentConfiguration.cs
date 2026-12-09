using Helix.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Helix.Infrastructure.Persistence.Configurations;

public class ClassMessageAttachmentConfiguration : IEntityTypeConfiguration<ClassMessageAttachment>
{
    public void Configure(EntityTypeBuilder<ClassMessageAttachment> builder)
    {
        builder.ToTable("class_message_attachments", table =>
        {
            table.HasCheckConstraint("ck_class_message_attachments_file_size", "file_size >= 0");
        });

        builder.HasKey(a => a.Id);
        builder.Property(a => a.Id)
            .HasColumnName("attachment_id")
            .UseIdentityAlwaysColumn();

        builder.Property(a => a.MessageId).HasColumnName("message_id").IsRequired();
        builder.Property(a => a.FileName).HasColumnName("file_name").IsRequired().HasMaxLength(255);
        builder.Property(a => a.FileUrl).HasColumnName("file_url").IsRequired().HasMaxLength(500);
        builder.Property(a => a.ContentType).HasColumnName("content_type").IsRequired().HasMaxLength(150);
        builder.Property(a => a.FileSize).HasColumnName("file_size").IsRequired();

        builder.HasOne(a => a.Message)
            .WithMany(m => m.Attachments)
            .HasForeignKey(a => a.MessageId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}
