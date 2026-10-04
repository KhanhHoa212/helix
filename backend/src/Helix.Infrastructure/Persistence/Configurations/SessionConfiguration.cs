using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Helix.Infrastructure.Persistence.Configurations;

public class SessionConfiguration : IEntityTypeConfiguration<Session>
{
    public void Configure(EntityTypeBuilder<Session> builder)
    {
        builder.ToTable("sessions", table =>
        {
            table.HasCheckConstraint("ck_sessions_status", "status IN ('upcoming', 'done', 'cancelled')");
            table.HasCheckConstraint("ck_sessions_time_range", "end_time > start_time");
        });

        builder.HasKey(s => s.Id);
        builder.Property(s => s.Id)
            .HasColumnName("session_id")
            .UseIdentityAlwaysColumn();

        builder.Property(s => s.ClassId).HasColumnName("class_id").IsRequired();
        builder.Property(s => s.MentorId).HasColumnName("mentor_id").IsRequired();
        builder.Property(s => s.SessionDate).HasColumnName("session_date").IsRequired();
        builder.Property(s => s.StartTime).HasColumnName("start_time").IsRequired();
        builder.Property(s => s.EndTime).HasColumnName("end_time").IsRequired();
        builder.Property(s => s.Status)
            .HasColumnName("status")
            .IsRequired()
            .HasMaxLength(20)
            .HasDefaultValue(SessionStatus.Upcoming)
            .HasConversion(
                v => v.ToString().ToLowerInvariant(),
                v => Enum.Parse<SessionStatus>(v, true));

        builder.Property(s => s.Title).HasColumnName("title").HasMaxLength(255).IsRequired(false);
        builder.Property(s => s.MeetingLink).HasColumnName("meeting_link").HasMaxLength(500);
        builder.Property(s => s.RecordingLink).HasColumnName("recording_link").HasMaxLength(500);
        builder.Property(s => s.Notes).HasColumnName("notes");
        builder.Property(s => s.CreatedAt).HasColumnName("created_at").HasDefaultValueSql("CURRENT_TIMESTAMP");
        builder.Property(s => s.UpdatedAt)
            .HasColumnName("updated_at")
            .HasDefaultValueSql("CURRENT_TIMESTAMP")
            .IsConcurrencyToken();

        builder.HasIndex(s => new { s.ClassId, s.SessionDate }).HasDatabaseName("idx_sessions_class_date");
        builder.HasIndex(s => new { s.MentorId, s.SessionDate }).HasDatabaseName("idx_sessions_mentor_date");

        builder.HasOne(s => s.Class)
            .WithMany(c => c.Sessions)
            .HasForeignKey(s => s.ClassId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne(s => s.Mentor)
            .WithMany()
            .HasForeignKey(s => s.MentorId)
            .OnDelete(DeleteBehavior.Restrict);
    }
}
