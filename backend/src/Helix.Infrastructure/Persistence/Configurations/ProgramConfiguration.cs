using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Helix.Infrastructure.Persistence.Configurations;

public class ProgramConfiguration : IEntityTypeConfiguration<Domain.Entities.Program>
{
    public void Configure(EntityTypeBuilder<Domain.Entities.Program> builder)
    {
        builder.ToTable("programs", table =>
        {
            table.HasCheckConstraint("ck_programs_status", "status IN ('draft', 'active', 'completed', 'archived')");
            table.HasCheckConstraint("ck_programs_date_range", "end_date IS NULL OR start_date IS NULL OR end_date >= start_date");
        });

        builder.HasKey(p => p.Id);
        builder.Property(p => p.Id)
            .HasColumnName("program_id")
            .UseIdentityAlwaysColumn();

        builder.Property(p => p.Name).HasColumnName("name").IsRequired().HasMaxLength(200);
        builder.Property(p => p.Description).HasColumnName("description");
        builder.Property(p => p.Status)
            .HasColumnName("status")
            .IsRequired()
            .HasMaxLength(20)
            .HasDefaultValue(ProgramStatus.Draft)
            .HasConversion(
                v => v.ToString().ToLowerInvariant(),
                v => Enum.Parse<ProgramStatus>(v, true));

        builder.Property(p => p.StartDate).HasColumnName("start_date");
        builder.Property(p => p.EndDate).HasColumnName("end_date");
        builder.Property(p => p.CoordinatorId).HasColumnName("coordinator_id");
        builder.Property(p => p.HopeSchoolLink).HasColumnName("hope_school_link").HasMaxLength(255);
        builder.Property(p => p.ShareReportWithHopeSchool)
            .HasColumnName("share_report_with_hope_school")
            .HasDefaultValue(false);
        builder.Property(p => p.CreatedAt).HasColumnName("created_at").HasDefaultValueSql("CURRENT_TIMESTAMP");
        builder.Property(p => p.UpdatedAt).HasColumnName("updated_at").HasDefaultValueSql("CURRENT_TIMESTAMP");

        builder.HasIndex(p => p.Status).HasDatabaseName("idx_programs_status");

        builder.HasOne(p => p.Coordinator)
            .WithMany()
            .HasForeignKey(p => p.CoordinatorId)
            .OnDelete(DeleteBehavior.SetNull);
    }
}
