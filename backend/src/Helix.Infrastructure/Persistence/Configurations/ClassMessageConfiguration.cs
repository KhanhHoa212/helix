using Helix.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Helix.Infrastructure.Persistence.Configurations;

public class ClassMessageConfiguration : IEntityTypeConfiguration<ClassMessage>
{
    public void Configure(EntityTypeBuilder<ClassMessage> builder)
    {
        builder.ToTable("class_messages");

        builder.HasKey(m => m.Id);
        builder.Property(m => m.Id)
            .HasColumnName("message_id")
            .UseIdentityAlwaysColumn();

        builder.Property(m => m.ClassId).HasColumnName("class_id").IsRequired();
        builder.Property(m => m.StudentId).HasColumnName("student_id").IsRequired();
        builder.Property(m => m.SenderId).HasColumnName("sender_id").IsRequired();
        builder.Property(m => m.SessionId).HasColumnName("session_id");
        builder.Property(m => m.Content).HasColumnName("content").IsRequired().HasMaxLength(2000);
        builder.Property(m => m.CreatedAt).HasColumnName("created_at").IsRequired();
        builder.Property(m => m.ReadAt).HasColumnName("read_at");

        builder.HasOne(m => m.Class)
            .WithMany()
            .HasForeignKey(m => m.ClassId)
            .OnDelete(DeleteBehavior.Cascade);

        builder.HasOne(m => m.Student)
            .WithMany()
            .HasForeignKey(m => m.StudentId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne(m => m.Sender)
            .WithMany()
            .HasForeignKey(m => m.SenderId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne(m => m.Session)
            .WithMany()
            .HasForeignKey(m => m.SessionId)
            .OnDelete(DeleteBehavior.SetNull);

        builder.HasIndex(m => new { m.ClassId, m.StudentId, m.CreatedAt })
            .HasDatabaseName("ix_class_messages_class_student_created");

        builder.HasIndex(m => new { m.ClassId, m.ReadAt })
            .HasDatabaseName("ix_class_messages_class_read");
    }
}
