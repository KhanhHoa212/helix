using Helix.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Helix.Infrastructure.Persistence.Configurations;

public class AssignmentAttachmentConfiguration : IEntityTypeConfiguration<AssignmentAttachment>
{
    public void Configure(EntityTypeBuilder<AssignmentAttachment> builder)
    {
        builder.ToTable("assignment_attachments");

        builder.HasKey(a => a.Id);
        builder.Property(a => a.Id)
            .HasColumnName("attachment_id")
            .UseIdentityAlwaysColumn();

        builder.Property(a => a.AssignmentId).HasColumnName("assignment_id").IsRequired();
        builder.Property(a => a.FileName).HasColumnName("file_name").IsRequired().HasMaxLength(255);
        builder.Property(a => a.FileUrl).HasColumnName("file_url").IsRequired().HasMaxLength(500);
        builder.Property(a => a.CreatedAt).HasColumnName("created_at").HasDefaultValueSql("CURRENT_TIMESTAMP");

        builder.HasOne(a => a.Assignment)
            .WithMany(asn => asn.Attachments)
            .HasForeignKey(a => a.AssignmentId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}
