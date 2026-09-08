using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Helix.Infrastructure.Persistence.Configurations;

public class MaterialConfiguration : IEntityTypeConfiguration<Material>
{
    public void Configure(EntityTypeBuilder<Material> builder)
    {
        builder.ToTable("materials", table =>
        {
            table.HasCheckConstraint("ck_materials_file_type", "file_type IN ('pdf', 'docx', 'video', 'link')");
            table.HasCheckConstraint("ck_materials_file_size", "file_size IS NULL OR file_size >= 0");
            table.HasCheckConstraint("ck_materials_level", "level IN ('beginner', 'elementary', 'intermediate', 'all')");
        });

        builder.HasKey(m => m.Id);
        builder.Property(m => m.Id)
            .HasColumnName("material_id")
            .UseIdentityAlwaysColumn();

        builder.Property(m => m.Title).HasColumnName("title").IsRequired().HasMaxLength(255);
        builder.Property(m => m.Description).HasColumnName("description");
        builder.Property(m => m.FileType)
            .HasColumnName("file_type")
            .IsRequired()
            .HasMaxLength(20)
            .HasConversion(
                v => v.ToString().ToLowerInvariant(),
                v => Enum.Parse<FileType>(v, true));

        builder.Property(m => m.FileUrl).HasColumnName("file_url").IsRequired().HasMaxLength(500);
        builder.Property(m => m.FileSize).HasColumnName("file_size");
        builder.Property(m => m.SkillAreaId).HasColumnName("skill_area_id").IsRequired();
        builder.Property(m => m.Level)
            .HasColumnName("level")
            .IsRequired()
            .HasMaxLength(20)
            .HasDefaultValue(MaterialLevel.All)
            .HasSentinel((MaterialLevel)(-1))
            .HasConversion(
                v => v.ToString().ToLowerInvariant(),
                v => Enum.Parse<MaterialLevel>(v, true));

        builder.Property(m => m.ClassId).HasColumnName("class_id");
        builder.Property(m => m.UploadedBy).HasColumnName("uploaded_by").IsRequired();
        builder.Property(m => m.CreatedAt).HasColumnName("created_at").HasDefaultValueSql("CURRENT_TIMESTAMP");

        builder.HasIndex(m => new { m.SkillAreaId, m.Level }).HasDatabaseName("idx_materials_skill_level");
        builder.HasIndex(m => m.ClassId).HasDatabaseName("idx_materials_class");

        builder.HasOne(m => m.SkillArea)
            .WithMany(s => s.Materials)
            .HasForeignKey(m => m.SkillAreaId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne(m => m.Class)
            .WithMany(c => c.Materials)
            .HasForeignKey(m => m.ClassId)
            .OnDelete(DeleteBehavior.SetNull);

        builder.HasOne(m => m.Uploader)
            .WithMany()
            .HasForeignKey(m => m.UploadedBy)
            .OnDelete(DeleteBehavior.Restrict);
    }
}
