using Helix.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Helix.Infrastructure.Persistence.Configurations;

public class RefreshTokenConfiguration : IEntityTypeConfiguration<RefreshToken>
{
    public void Configure(EntityTypeBuilder<RefreshToken> builder)
    {
        builder.ToTable("refresh_tokens", table =>
        {
            table.HasCheckConstraint(
                "ck_refresh_tokens_revoked_reason",
                "revoked_reason IS NULL OR revoked_reason IN ('logout', 'rotated', 'compromised', 'expired')");
        });

        builder.HasKey(r => r.Id);
        builder.Property(r => r.Id)
            .HasColumnName("token_id")
            .UseIdentityAlwaysColumn();

        builder.Property(r => r.UserId).HasColumnName("user_id").IsRequired();
        builder.Property(r => r.Token).HasColumnName("token").IsRequired().HasMaxLength(500);
        builder.Property(r => r.ExpiresAt).HasColumnName("expires_at").IsRequired();
        builder.Property(r => r.SessionExpiresAt).HasColumnName("session_expires_at").IsRequired();
        builder.Property(r => r.IsRevoked).HasColumnName("is_revoked").HasDefaultValue(false);
        // Concurrency token: every revocation UPDATE carries `WHERE revoked_at IS NULL (original)`,
        // so two requests racing on the same refresh token cannot both rotate it successfully.
        builder.Property(r => r.RevokedAt).HasColumnName("revoked_at").IsConcurrencyToken();
        builder.Property(r => r.ReplacedByToken).HasColumnName("replaced_by_token").HasMaxLength(500);
        builder.Property(r => r.RevokedReason).HasColumnName("revoked_reason").HasMaxLength(20);
        builder.Property(r => r.IpAddress).HasColumnName("ip_address").HasMaxLength(45);  // supports IPv6
        builder.Property(r => r.UserAgent).HasColumnName("user_agent").HasMaxLength(500);
        builder.Property(r => r.CreatedAt).HasColumnName("created_at").HasDefaultValueSql("CURRENT_TIMESTAMP");

        builder.HasIndex(r => r.Token).IsUnique().HasDatabaseName("uq_refresh_tokens_token");
        builder.HasIndex(r => r.UserId).HasDatabaseName("idx_refresh_tokens_user");
        builder.HasIndex(r => new { r.UserId, r.IsRevoked }).HasDatabaseName("idx_refresh_tokens_user_active");
        // Purge scan: rows of sessions past their hard end.
        builder.HasIndex(r => r.SessionExpiresAt).HasDatabaseName("idx_refresh_tokens_session_expires");

        builder.HasOne(r => r.User)
            .WithMany(u => u.RefreshTokens)
            .HasForeignKey(r => r.UserId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}

