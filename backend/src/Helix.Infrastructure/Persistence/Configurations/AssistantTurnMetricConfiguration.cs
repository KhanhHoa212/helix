using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Helix.Infrastructure.Persistence.Configurations;

public sealed class AssistantTurnMetricConfiguration : IEntityTypeConfiguration<AssistantTurnMetric>
{
    public void Configure(EntityTypeBuilder<AssistantTurnMetric> builder)
    {
        builder.ToTable("assistant_turn_metrics", table =>
        {
            table.HasCheckConstraint("ck_assistant_turn_metrics_path", "path IN ('agent', 'interpreter', 'interpreter_fallback')");
        });

        builder.HasKey(m => m.Id);
        builder.Property(m => m.Id).HasColumnName("metric_id").UseIdentityAlwaysColumn();
        builder.Property(m => m.ConversationId).HasColumnName("conversation_id").IsRequired();
        builder.Property(m => m.OccurredAt).HasColumnName("occurred_at").IsRequired();
        builder.Property(m => m.Path)
            .HasColumnName("path")
            .IsRequired()
            .HasMaxLength(30)
            .HasConversion(
                v => AssistantEnumText.ToSnakeCase(v.ToString()),
                v => Enum.Parse<AssistantTurnPath>(AssistantEnumText.ToPascalCase(v), true));
        builder.Property(m => m.Model).HasColumnName("model").HasMaxLength(100);
        builder.Property(m => m.PromptVersion).HasColumnName("prompt_version").HasMaxLength(100);
        builder.Property(m => m.Succeeded).HasColumnName("succeeded").IsRequired();
        builder.Property(m => m.ErrorCode).HasColumnName("error_code").HasMaxLength(64);
        builder.Property(m => m.InputTokens).HasColumnName("input_tokens");
        builder.Property(m => m.OutputTokens).HasColumnName("output_tokens");
        builder.Property(m => m.LatencyMs).HasColumnName("latency_ms").IsRequired();
        builder.Property(m => m.ToolHops).HasColumnName("tool_hops");
        builder.Property(m => m.UsedFallbackModel).HasColumnName("used_fallback_model").IsRequired().HasDefaultValue(false);

        builder.HasIndex(m => m.OccurredAt).HasDatabaseName("idx_assistant_turn_metrics_occurred_at");
        builder.HasIndex(m => m.ConversationId).HasDatabaseName("idx_assistant_turn_metrics_conversation");

        // The conversation summary row is never deleted, so this cascade only matters if that ever changes.
        builder.HasOne(m => m.Conversation)
            .WithMany()
            .HasForeignKey(m => m.ConversationId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}
