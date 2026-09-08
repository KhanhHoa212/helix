using Helix.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Helix.Infrastructure.Persistence.Configurations;

public class SkillAreaConfiguration : IEntityTypeConfiguration<SkillArea>
{
    public void Configure(EntityTypeBuilder<SkillArea> builder)
    {
        builder.ToTable("skill_areas");

        builder.HasKey(s => s.Id);
        builder.Property(s => s.Id)
            .HasColumnName("skill_area_id")
            .UseIdentityAlwaysColumn();

        builder.Property(s => s.Name)
            .HasColumnName("name")
            .IsRequired()
            .HasMaxLength(100);

        builder.HasIndex(s => s.Name).IsUnique().HasDatabaseName("uq_skill_area_name");
    }
}
