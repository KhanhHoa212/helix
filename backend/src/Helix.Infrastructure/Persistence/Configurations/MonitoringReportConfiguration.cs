using Helix.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
namespace Helix.Infrastructure.Persistence.Configurations;

public class MonitoringReportConfiguration : IEntityTypeConfiguration<MonitoringReport>
{
    public void Configure(EntityTypeBuilder<MonitoringReport> b)
    {
        b.ToTable("monitoring_reports"); b.HasKey(r => r.Id);
        b.Property(r => r.Id).HasColumnName("id");
        b.Property(r => r.ActorId).HasColumnName("actor_id");
        b.Property(r => r.Audience).HasColumnName("audience").HasMaxLength(30);
        b.Property(r => r.View).HasColumnName("view").HasMaxLength(30);
        b.Property(r => r.ScopeJson).HasColumnName("scope_json").HasColumnType("jsonb");
        b.Property(r => r.RulesVersion).HasColumnName("rules_version").HasMaxLength(50);
        b.Property(r => r.Language).HasColumnName("language").HasMaxLength(5);
        b.Property(r => r.CreatedAt).HasColumnName("created_at");
        b.Property(r => r.ExpiresAt).HasColumnName("expires_at");
        b.Property(r => r.Status).HasColumnName("status").HasMaxLength(20);
        b.Property(r => r.DatasetKey).HasColumnName("dataset_key").HasMaxLength(1024);
        b.Property(r => r.WorkbookKey).HasColumnName("workbook_key").HasMaxLength(1024);
        b.Property(r => r.CsvKey).HasColumnName("csv_key").HasMaxLength(1024);
        b.HasIndex(r => new { r.Status, r.ExpiresAt });
        b.HasIndex(r => new { r.ActorId, r.CreatedAt });
        b.HasOne<User>().WithMany().HasForeignKey(r => r.ActorId).OnDelete(DeleteBehavior.Cascade);
    }
}
