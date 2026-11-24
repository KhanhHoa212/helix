using Helix.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Helix.Infrastructure.Persistence.Configurations;

public class LearningProfileConfiguration : IEntityTypeConfiguration<LearningProfile>
{
    public void Configure(EntityTypeBuilder<LearningProfile> builder)
    {
        builder.ToTable("learning_profiles");

        builder.HasKey(x => x.Id);

        builder.Property(x => x.LearningGoals)
            .HasMaxLength(1000);

        builder.Property(x => x.TargetSkills)
            .HasColumnType("jsonb");

        // One-to-One relationship with User
        builder.HasOne(lp => lp.Student)
            .WithOne(u => u.LearningProfile)
            .HasForeignKey<LearningProfile>(lp => lp.StudentId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}
