using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Helix.Infrastructure.Persistence.Configurations;

public class NotificationConfiguration : IEntityTypeConfiguration<Notification>
{
    public void Configure(EntityTypeBuilder<Notification> builder)
    {
        builder.ToTable("notifications", table =>
        {
            table.HasCheckConstraint("ck_notifications_type", "type IN ('new_assignment', 'grade_returned', 'deadline_reminder', 'enrollment', 'system', 'session_changed', 'session_cancelled', 'submission_received', 'material_added', 'mentor_assigned', 'assignment_schedule_failed')");
        });

        builder.HasKey(n => n.Id);
        builder.Property(n => n.Id)
            .HasColumnName("notification_id")
            .UseIdentityAlwaysColumn();

        builder.Property(n => n.UserId).HasColumnName("user_id").IsRequired();
        builder.Property(n => n.Type)
            .HasColumnName("type")
            .IsRequired()
            .HasMaxLength(50)
            .HasConversion(
                v => ConvertToSnakeCase(v.ToString()),
                v => Enum.Parse<NotificationType>(ConvertToPascalCase(v), true));

        builder.Property(n => n.Title).HasColumnName("title").IsRequired().HasMaxLength(255);
        builder.Property(n => n.Content).HasColumnName("content").HasMaxLength(500);
        builder.Property(n => n.LinkUrl).HasColumnName("link_url").HasMaxLength(500);
        builder.Property(n => n.IsRead).HasColumnName("is_read").HasDefaultValue(false);
        builder.Property(n => n.CreatedAt).HasColumnName("created_at").HasDefaultValueSql("CURRENT_TIMESTAMP");

        builder.HasIndex(n => new { n.UserId, n.IsRead }).HasDatabaseName("idx_notifications_user_read");
        builder.HasIndex(n => n.CreatedAt).HasDatabaseName("idx_notifications_created");
        // Serves the paged list: WHERE user_id = ? ORDER BY created_at DESC, notification_id DESC.
        // Built CONCURRENTLY: a plain CREATE INDEX blocks every INSERT into notifications, and most
        // business commands insert notifications in their own transaction.
        builder.HasIndex(n => new { n.UserId, n.CreatedAt, n.Id })
            .IsDescending(false, true, true)
            .IsCreatedConcurrently()
            .HasDatabaseName("idx_notifications_user_created");

        builder.HasOne(n => n.User)
            .WithMany(u => u.Notifications)
            .HasForeignKey(n => n.UserId)
            .OnDelete(DeleteBehavior.Cascade);
    }

    private static string ConvertToSnakeCase(string value)
    {
        return string.Concat(value.Select((c, i) =>
            i > 0 && char.IsUpper(c) ? "_" + char.ToLowerInvariant(c) : char.ToLowerInvariant(c).ToString()));
    }

    private static string ConvertToPascalCase(string value)
    {
        return string.Concat(value.Split('_').Select(s =>
            char.ToUpperInvariant(s[0]) + s[1..]));
    }
}
