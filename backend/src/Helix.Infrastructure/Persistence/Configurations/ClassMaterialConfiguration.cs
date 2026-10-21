using Helix.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Helix.Infrastructure.Persistence.Configurations;

public class ClassMaterialConfiguration : IEntityTypeConfiguration<ClassMaterial>
{
    public void Configure(EntityTypeBuilder<ClassMaterial> builder)
    {
        builder.ToTable("class_materials");
        builder.HasKey(x => new { x.ClassId, x.MaterialId });
        builder.Property(x => x.ClassId).HasColumnName("class_id");
        builder.Property(x => x.MaterialId).HasColumnName("material_id");
        builder.Property(x => x.AttachedBy).HasColumnName("attached_by");
        builder.Property(x => x.AttachedAt).HasColumnName("attached_at");
        builder.HasOne(x => x.Class).WithMany().HasForeignKey(x => x.ClassId).OnDelete(DeleteBehavior.Cascade);
        builder.HasOne(x => x.Material).WithMany(x => x.ClassMaterials).HasForeignKey(x => x.MaterialId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<User>().WithMany().HasForeignKey(x => x.AttachedBy).OnDelete(DeleteBehavior.Restrict);
    }
}
