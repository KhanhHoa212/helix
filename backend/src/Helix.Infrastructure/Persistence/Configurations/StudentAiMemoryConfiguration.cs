using Helix.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Helix.Infrastructure.Persistence.Configurations;

public sealed class StudentAiMemoryConfiguration : IEntityTypeConfiguration<StudentAiMemory>
{
    public void Configure(EntityTypeBuilder<StudentAiMemory> builder)
    {
        builder.ToTable("student_ai_memories");

        builder.HasKey(x => x.Id);
        builder.HasIndex(x => x.StudentId).IsUnique();

        builder.Property(x => x.EffectiveCefrLevel).HasMaxLength(10).IsRequired();
        builder.Property(x => x.CoreProfileJson).HasColumnType("jsonb").IsRequired();
        builder.Property(x => x.SkillMasteryJson).HasColumnType("jsonb").IsRequired();
        builder.Property(x => x.LearningMemoryJson).HasColumnType("jsonb").IsRequired();
        builder.Property(x => x.UpdatedAt).IsConcurrencyToken();

        builder.HasOne(x => x.Student)
            .WithOne()
            .HasForeignKey<StudentAiMemory>(x => x.StudentId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}