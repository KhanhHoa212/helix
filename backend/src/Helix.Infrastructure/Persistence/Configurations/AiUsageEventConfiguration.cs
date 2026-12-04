using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Helix.Infrastructure.Persistence.Configurations;

public sealed class AiUsageEventConfiguration : IEntityTypeConfiguration<AiUsageEvent>
{
    public void Configure(EntityTypeBuilder<AiUsageEvent> builder)
    {
        var featureValues = string.Join(", ", Enum.GetValues<AiFeature>()
            .Select(f => $"'{AssistantEnumText.ToSnakeCase(f.ToString())}'"));

        builder.ToTable("ai_usage_events", table =>
        {
            table.HasCheckConstraint("ck_ai_usage_events_feature", $"feature IN ({featureValues})");
            table.HasCheckConstraint("ck_ai_usage_events_outcome", "outcome IN ('succeeded', 'failed', 'canceled')");
        });

        builder.HasKey(e => e.Id);
        builder.Property(e => e.Id).HasColumnName("event_id").UseIdentityAlwaysColumn();
        builder.Property(e => e.Feature)
            .HasColumnName("feature")
            .IsRequired()
            .HasMaxLength(40)
            .HasConversion(
                v => AssistantEnumText.ToSnakeCase(v.ToString()),
                v => Enum.Parse<AiFeature>(AssistantEnumText.ToPascalCase(v), true));
        builder.Property(e => e.OccurredAt).HasColumnName("occurred_at").IsRequired();
        builder.Property(e => e.LocalDay).HasColumnName("local_day").IsRequired();
        builder.Property(e => e.UserId).HasColumnName("user_id");
        builder.Property(e => e.Outcome)
            .HasColumnName("outcome")
            .IsRequired()
            .HasMaxLength(20)
            .HasConversion(
                v => AssistantEnumText.ToSnakeCase(v.ToString()),
                v => Enum.Parse<AiUsageOutcome>(AssistantEnumText.ToPascalCase(v), true));
        builder.Property(e => e.ErrorCode).HasColumnName("error_code").HasMaxLength(64);
        builder.Property(e => e.Model).HasColumnName("model").HasMaxLength(100);
        builder.Property(e => e.Requests).HasColumnName("requests").IsRequired();
        builder.Property(e => e.UsedFallbackModel).HasColumnName("used_fallback_model").IsRequired().HasDefaultValue(false);
        builder.Property(e => e.InputTokens).HasColumnName("input_tokens");
        builder.Property(e => e.OutputTokens).HasColumnName("output_tokens");
        builder.Property(e => e.ThinkingTokens).HasColumnName("thinking_tokens");
        builder.Property(e => e.LatencyMs).HasColumnName("latency_ms").IsRequired();

        builder.HasIndex(e => new { e.Feature, e.LocalDay }).HasDatabaseName("idx_ai_usage_events_feature_day");
        builder.HasIndex(e => e.LocalDay).HasDatabaseName("idx_ai_usage_events_day");
        builder.HasIndex(e => e.UserId).HasDatabaseName("idx_ai_usage_events_user");
        builder.HasIndex(e => new { e.Feature, e.OccurredAt }).HasDatabaseName("idx_ai_usage_events_feature_occurred");
        builder.HasIndex(e => e.OccurredAt).HasDatabaseName("idx_ai_usage_events_occurred");

        // Deleting an account keeps the usage rows, only detached from the user.
        builder.HasOne(e => e.User)
            .WithMany()
            .HasForeignKey(e => e.UserId)
            .OnDelete(DeleteBehavior.SetNull);
    }
}
