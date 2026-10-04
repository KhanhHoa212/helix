using Helix.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Helix.Infrastructure.Persistence.Configurations;

public class MaterialFolderConfiguration : IEntityTypeConfiguration<MaterialFolder>
{
    public void Configure(EntityTypeBuilder<MaterialFolder> builder)
    {
        builder.ToTable("material_folders", table =>
            table.HasCheckConstraint("ck_material_folders_owner", "library_owner_id >= 0"));
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).HasColumnName("folder_id").UseIdentityAlwaysColumn();
        builder.Property(x => x.Name).HasColumnName("name").HasMaxLength(255).IsRequired();
        builder.Property(x => x.NormalizedName).HasColumnName("normalized_name").HasMaxLength(255).IsRequired();
        builder.Property(x => x.LibraryOwnerId).HasColumnName("library_owner_id");
        builder.Property(x => x.ParentId).HasColumnName("parent_id");
        builder.Property(x => x.CreatedBy).HasColumnName("created_by");
        builder.Property(x => x.CreatedAt).HasColumnName("created_at");
        builder.HasOne(x => x.Parent).WithMany().HasForeignKey(x => x.ParentId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<User>().WithMany().HasForeignKey(x => x.CreatedBy).OnDelete(DeleteBehavior.Restrict);
        builder.HasIndex(x => new { x.LibraryOwnerId, x.ParentId, x.NormalizedName })
            .IsUnique().AreNullsDistinct(false).HasDatabaseName("uq_material_folders_name");
    }
}
