using Helix.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Helix.Infrastructure.Persistence.Configurations;

public sealed class GoogleCalendarConnectionConfiguration : IEntityTypeConfiguration<GoogleCalendarConnection>
{
    public void Configure(EntityTypeBuilder<GoogleCalendarConnection> b)
    {
        b.ToTable("google_calendar_connections");
        b.HasKey(x => x.Id);
        b.Property(x => x.Id).HasColumnName("id");
        b.Property(x => x.UserId).HasColumnName("user_id");
        b.Property(x => x.ConnectionKey).HasColumnName("connection_key").HasMaxLength(32);
        b.Property(x => x.GoogleSubject).HasColumnName("google_subject").HasMaxLength(255);
        b.Property(x => x.AccountEmail).HasColumnName("account_email").HasMaxLength(320);
        b.Property(x => x.ProtectedRefreshToken).HasColumnName("protected_refresh_token");
        b.Property(x => x.CalendarId).HasColumnName("calendar_id").HasMaxLength(1024);
        b.Property(x => x.ManagedEventsJson).HasColumnName("managed_events_json").HasColumnType("jsonb");
        b.Property(x => x.PendingStateHash).HasColumnName("pending_state_hash").HasMaxLength(64);
        b.Property(x => x.ProtectedVerifier).HasColumnName("protected_verifier");
        b.Property(x => x.PendingExpiresAt).HasColumnName("pending_expires_at");
        b.Property(x => x.LeaseUntil).HasColumnName("lease_until");
        b.Property(x => x.NextSyncAt).HasColumnName("next_sync_at");
        b.Property(x => x.LastSyncedAt).HasColumnName("last_synced_at");
        b.Property(x => x.ChangeVersion).HasColumnName("change_version").HasDefaultValue(0L);
        b.Property(x => x.LastMeetError).HasColumnName("last_meet_error").HasMaxLength(50);
        b.Property(x => x.LastError).HasColumnName("last_error").HasMaxLength(50);
        b.Property(x => x.NeedsReconnect).HasColumnName("needs_reconnect");
        b.Property(x => x.CreatedAt).HasColumnName("created_at");
        b.Property(x => x.UpdatedAt).HasColumnName("updated_at");
        b.HasIndex(x => x.UserId).IsUnique();
        b.HasIndex(x => x.PendingStateHash).IsUnique();
        b.HasIndex(x => x.NextSyncAt);
        b.HasOne(x => x.User).WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
    }
}
