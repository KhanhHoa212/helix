using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Helix.Infrastructure.Persistence.Configurations;

public class OutboxEmailJobConfiguration : IEntityTypeConfiguration<OutboxEmailJob>
{
    public void Configure(EntityTypeBuilder<OutboxEmailJob> builder)
    {
        builder.ToTable("outbox_email_jobs", table =>
        {
            table.HasCheckConstraint("ck_outbox_email_jobs_status", "status IN ('pending', 'processing', 'sent', 'failed')");
        });

        builder.HasKey(job => job.Id);
        builder.Property(job => job.Id).HasColumnName("outbox_email_job_id").UseIdentityAlwaysColumn();
        builder.Property(job => job.ToEmail).HasColumnName("to_email").HasMaxLength(255).IsRequired();
        builder.Property(job => job.Subject).HasColumnName("subject").HasMaxLength(255).IsRequired();
        builder.Property(job => job.Body).HasColumnName("body").IsRequired();
        builder.Property(job => job.ExpiresAt).HasColumnName("expires_at");
        builder.Property(job => job.Status).HasColumnName("status").HasMaxLength(20)
            .HasDefaultValue(OutboxEmailStatus.Pending)
            .HasConversion(value => value.ToString().ToLowerInvariant(), value => Enum.Parse<OutboxEmailStatus>(value, true));
        builder.Property(job => job.RetryCount).HasColumnName("retry_count").HasDefaultValue(0);
        builder.Property(job => job.LastError).HasColumnName("last_error").HasMaxLength(1000);
        builder.Property(job => job.SentAt).HasColumnName("sent_at");
        builder.Property(job => job.ClaimedAt).HasColumnName("claimed_at");
        builder.Property(job => job.ClaimedBy).HasColumnName("claimed_by").HasMaxLength(128);
        builder.Property(job => job.CreatedAt).HasColumnName("created_at").HasDefaultValueSql("CURRENT_TIMESTAMP");
        builder.Property(job => job.UpdatedAt).HasColumnName("updated_at").HasDefaultValueSql("CURRENT_TIMESTAMP").IsConcurrencyToken();

        builder.HasIndex(job => new { job.Status, job.CreatedAt }).HasDatabaseName("idx_outbox_email_jobs_status_created");
    }
}
