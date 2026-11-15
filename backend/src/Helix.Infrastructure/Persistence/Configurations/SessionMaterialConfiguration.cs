using Helix.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Helix.Infrastructure.Persistence.Configurations;

public class SessionMaterialConfiguration : IEntityTypeConfiguration<SessionMaterial>
{
    public void Configure(EntityTypeBuilder<SessionMaterial> builder)
    {
        builder.ToTable("session_materials", table =>
            table.HasCheckConstraint("ck_session_materials_display_order", "display_order >= 0"));
        builder.HasKey(item => new { item.SessionId, item.MaterialId });
        builder.Property(item => item.SessionId).HasColumnName("session_id");
        builder.Property(item => item.MaterialId).HasColumnName("material_id");
        builder.Property(item => item.DisplayOrder).HasColumnName("display_order").HasDefaultValue((short)0);
        builder.Property(item => item.IsPostSession).HasColumnName("is_post_session").HasDefaultValue(false).IsConcurrencyToken();
        builder.Property(item => item.AttachedBy).HasColumnName("attached_by");
        builder.Property(item => item.AttachedAt).HasColumnName("attached_at").HasDefaultValueSql("CURRENT_TIMESTAMP");
        builder.HasIndex(item => new { item.SessionId, item.DisplayOrder }).HasDatabaseName("idx_session_materials_order");

        builder.HasOne(item => item.Session).WithMany(session => session.SessionMaterials)
            .HasForeignKey(item => item.SessionId).OnDelete(DeleteBehavior.Cascade);
        builder.HasOne(item => item.Material).WithMany(material => material.SessionMaterials)
            .HasForeignKey(item => item.MaterialId).OnDelete(DeleteBehavior.Cascade);
        builder.HasOne(item => item.Attacher).WithMany()
            .HasForeignKey(item => item.AttachedBy).OnDelete(DeleteBehavior.Restrict);
    }
}
