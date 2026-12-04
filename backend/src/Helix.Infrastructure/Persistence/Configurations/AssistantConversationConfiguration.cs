using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Helix.Infrastructure.Persistence.Configurations;

public sealed class AssistantConversationConfiguration : IEntityTypeConfiguration<AssistantConversation>
{
    public void Configure(EntityTypeBuilder<AssistantConversation> builder)
    {
        builder.ToTable("assistant_conversations", table =>
        {
            table.HasCheckConstraint("ck_assistant_conversations_status", "status IN ('drafting', 'completed')");
        });

        builder.HasKey(c => c.Id);
        builder.Property(c => c.Id).HasColumnName("conversation_id").UseIdentityAlwaysColumn();
        builder.Property(c => c.UserId).HasColumnName("user_id").IsRequired();
        builder.Property(c => c.Title).HasColumnName("title").HasMaxLength(200);
        builder.Property(c => c.Status)
            .HasColumnName("status")
            .IsRequired()
            .HasMaxLength(30)
            .HasDefaultValue(AssistantConversationStatus.Drafting)
            .HasConversion(
                v => AssistantEnumText.ToSnakeCase(v.ToString()),
                v => Enum.Parse<AssistantConversationStatus>(AssistantEnumText.ToPascalCase(v), true));
        builder.Property(c => c.CurrentDraftJson).HasColumnName("current_draft").HasColumnType("jsonb");
        builder.Property(c => c.CreatedClassId).HasColumnName("created_class_id");
        builder.Property(c => c.CreatedProgramId).HasColumnName("created_program_id");
        builder.Property(c => c.CreatedCourseId).HasColumnName("created_course_id");
        builder.Property(c => c.ProgramCreatedAt).HasColumnName("program_created_at");
        builder.Property(c => c.CourseCreatedAt).HasColumnName("course_created_at");
        builder.Property(c => c.ClassCreatedAt).HasColumnName("class_created_at");
        builder.Property(c => c.UserMessageCount).HasColumnName("user_message_count").HasDefaultValue(0);
        builder.Property(c => c.AssistantMessageCount).HasColumnName("assistant_message_count").HasDefaultValue(0);
        builder.Property(c => c.AiErrorCount).HasColumnName("ai_error_count").HasDefaultValue(0);
        builder.Property(c => c.ThumbsUpCount).HasColumnName("thumbs_up_count").HasDefaultValue(0);
        builder.Property(c => c.ThumbsDownCount).HasColumnName("thumbs_down_count").HasDefaultValue(0);
        builder.Property(c => c.InputTokensTotal).HasColumnName("input_tokens_total").HasDefaultValue(0L);
        builder.Property(c => c.OutputTokensTotal).HasColumnName("output_tokens_total").HasDefaultValue(0L);
        builder.Property(c => c.LatencyMsTotal).HasColumnName("latency_ms_total").HasDefaultValue(0L);
        builder.Property(c => c.CreatedAt).HasColumnName("created_at").HasDefaultValueSql("CURRENT_TIMESTAMP");
        builder.Property(c => c.UpdatedAt).HasColumnName("updated_at").HasDefaultValueSql("CURRENT_TIMESTAMP").IsConcurrencyToken();
        builder.Property(c => c.LastMessageAt).HasColumnName("last_message_at").HasDefaultValueSql("CURRENT_TIMESTAMP");
        builder.Property(c => c.DeletedAt).HasColumnName("deleted_at");
        builder.Property(c => c.ContentPurgedAt).HasColumnName("content_purged_at");

        builder.HasIndex(c => new { c.UserId, c.LastMessageAt })
            .HasDatabaseName("idx_assistant_conversations_user_last")
            .IsDescending(false, true)
            .HasFilter("deleted_at IS NULL AND content_purged_at IS NULL");
        builder.HasIndex(c => c.LastMessageAt)
            .HasDatabaseName("idx_assistant_conversations_last_message")
            .HasFilter("content_purged_at IS NULL");
        builder.HasIndex(c => c.CreatedClassId).HasDatabaseName("idx_assistant_conversations_created_class");
        builder.HasIndex(c => c.CreatedProgramId).HasDatabaseName("idx_assistant_conversations_created_program");
        builder.HasIndex(c => c.CreatedCourseId).HasDatabaseName("idx_assistant_conversations_created_course");

        builder.HasOne(c => c.User)
            .WithMany()
            .HasForeignKey(c => c.UserId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne(c => c.CreatedClass)
            .WithMany()
            .HasForeignKey(c => c.CreatedClassId)
            .OnDelete(DeleteBehavior.SetNull);

        builder.HasOne(c => c.CreatedProgram)
            .WithMany()
            .HasForeignKey(c => c.CreatedProgramId)
            .OnDelete(DeleteBehavior.SetNull);

        builder.HasOne(c => c.CreatedCourse)
            .WithMany()
            .HasForeignKey(c => c.CreatedCourseId)
            .OnDelete(DeleteBehavior.SetNull);

        builder.HasMany(c => c.Messages)
            .WithOne(m => m.Conversation)
            .HasForeignKey(m => m.ConversationId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}

public sealed class AssistantMessageConfiguration : IEntityTypeConfiguration<AssistantMessage>
{
    public void Configure(EntityTypeBuilder<AssistantMessage> builder)
    {
        builder.ToTable("assistant_messages", table =>
        {
            table.HasCheckConstraint("ck_assistant_messages_role", "role IN ('user', 'assistant', 'system')");
            table.HasCheckConstraint("ck_assistant_messages_kind", "kind IN ('text', 'draft_edit', 'error', 'class_created', 'program_created', 'course_created')");
            table.HasCheckConstraint("ck_assistant_messages_feedback", "feedback IS NULL OR feedback IN (-1, 1)");
        });

        builder.HasKey(m => m.Id);
        builder.Property(m => m.Id).HasColumnName("message_id").UseIdentityAlwaysColumn();
        builder.Property(m => m.ConversationId).HasColumnName("conversation_id").IsRequired();
        builder.Property(m => m.ClientMessageId).HasColumnName("client_message_id");
        builder.Property(m => m.Role)
            .HasColumnName("role")
            .IsRequired()
            .HasMaxLength(20)
            .HasConversion(
                v => AssistantEnumText.ToSnakeCase(v.ToString()),
                v => Enum.Parse<AssistantMessageRole>(AssistantEnumText.ToPascalCase(v), true));
        builder.Property(m => m.Kind)
            .HasColumnName("kind")
            .IsRequired()
            .HasMaxLength(30)
            .HasConversion(
                v => AssistantEnumText.ToSnakeCase(v.ToString()),
                v => Enum.Parse<AssistantMessageKind>(AssistantEnumText.ToPascalCase(v), true));
        builder.Property(m => m.Content).HasColumnName("content").HasColumnType("text").IsRequired();
        builder.Property(m => m.PayloadJson).HasColumnName("payload").HasColumnType("jsonb");
        builder.Property(m => m.Model).HasColumnName("model").HasMaxLength(100);
        builder.Property(m => m.PromptVersion).HasColumnName("prompt_version").HasMaxLength(100);
        builder.Property(m => m.ErrorCode).HasColumnName("error_code").HasMaxLength(100);
        builder.Property(m => m.InputTokens).HasColumnName("input_tokens");
        builder.Property(m => m.OutputTokens).HasColumnName("output_tokens");
        builder.Property(m => m.LatencyMs).HasColumnName("latency_ms");
        builder.Property(m => m.Feedback).HasColumnName("feedback");
        builder.Property(m => m.FeedbackAt).HasColumnName("feedback_at");
        builder.Property(m => m.CreatedAt).HasColumnName("created_at");

        builder.HasIndex(m => new { m.ConversationId, m.Id }).HasDatabaseName("idx_assistant_messages_conversation");
        // Unique over the whole table so a retry that does not know its conversation id still finds the old message.
        builder.HasIndex(m => m.ClientMessageId)
            .IsUnique()
            .HasDatabaseName("uq_assistant_messages_client_message_id")
            .HasFilter("client_message_id IS NOT NULL");
    }
}

internal static class AssistantEnumText
{
    public static string ToSnakeCase(string value) => string.Concat(value.Select((c, i) =>
        i > 0 && char.IsUpper(c) ? "_" + char.ToLowerInvariant(c) : char.ToLowerInvariant(c).ToString()));

    public static string ToPascalCase(string value) => string.Concat(value.Split('_').Select(s =>
        char.ToUpperInvariant(s[0]) + s[1..]));
}
