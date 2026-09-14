using Helix.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Helix.Infrastructure.Persistence.Configurations;

public class AuditLogConfiguration : IEntityTypeConfiguration<AuditLog>
{
    public void Configure(EntityTypeBuilder<AuditLog> builder)
    {
        builder.ToTable("audit_logs");

        builder.HasKey(a => a.Id);
        builder.Property(a => a.Id)
            .HasColumnName("audit_log_id")
            .UseIdentityAlwaysColumn();

        builder.Property(a => a.ActorUserId).HasColumnName("actor_user_id");
        builder.Property(a => a.Action).HasColumnName("action").IsRequired().HasMaxLength(100);
        builder.Property(a => a.EntityType).HasColumnName("entity_type").HasMaxLength(100);
        builder.Property(a => a.EntityId).HasColumnName("entity_id").HasMaxLength(50);
        builder.Property(a => a.Details).HasColumnName("details").HasMaxLength(1000);
        builder.Property(a => a.IpAddress).HasColumnName("ip_address").HasMaxLength(45);
        builder.Property(a => a.UserAgent).HasColumnName("user_agent").HasMaxLength(500);
        builder.Property(a => a.CreatedAt).HasColumnName("created_at").HasDefaultValueSql("CURRENT_TIMESTAMP");
        builder.Property(a => a.UpdatedAt).HasColumnName("updated_at").HasDefaultValueSql("CURRENT_TIMESTAMP");

        // Matches the read pattern exactly: WHERE (actor/action/date) + ORDER BY CreatedAt DESC, Id DESC.
        // The leftmost column also serves plain CreatedAt range filters, so no separate single-column index.
        builder.HasIndex(a => new { a.CreatedAt, a.Id })
            .IsDescending(true, true)
            .HasDatabaseName("idx_audit_logs_created_id");
        builder.HasIndex(a => a.ActorUserId).HasDatabaseName("idx_audit_logs_actor");
        builder.HasIndex(a => a.Action).HasDatabaseName("idx_audit_logs_action");

        // Audit rows must survive their actor: users are soft-deleted (BR-42),
        // and SetNull is the belt-and-suspenders guarantee for append-only history.
        builder.HasOne(a => a.Actor)
            .WithMany()
            .HasForeignKey(a => a.ActorUserId)
            .OnDelete(DeleteBehavior.SetNull);
    }
}
