using Helix.Domain.Common;
using Helix.Domain.Enums;

namespace Helix.Domain.Entities;

/// <summary>
/// One chat with the class creation assistant. The row survives forever as a summary;
/// its messages, title and draft are removed when the user deletes it or retention expires.
/// Maps to DB table: assistant_conversations
/// </summary>
public class AssistantConversation : BaseEntity
{
    public long UserId { get; set; }
    public User User { get; set; } = null!;

    public string? Title { get; set; }
    public AssistantConversationStatus Status { get; set; } = AssistantConversationStatus.Drafting;

    /// <summary>Latest draft as JSON. Mentors are stored by id only.</summary>
    public string? CurrentDraftJson { get; set; }

    public long? CreatedClassId { get; set; }
    public Class? CreatedClass { get; set; }

    public long? CreatedProgramId { get; set; }
    public Program? CreatedProgram { get; set; }

    public long? CreatedCourseId { get; set; }
    public Course? CreatedCourse { get; set; }

    /// <summary>When each thing was created. Never cleared, so statistics stay when the record is deleted later.</summary>
    public DateTimeOffset? ProgramCreatedAt { get; set; }
    public DateTimeOffset? CourseCreatedAt { get; set; }
    public DateTimeOffset? ClassCreatedAt { get; set; }

    public int UserMessageCount { get; set; }
    public int AssistantMessageCount { get; set; }
    public int AiErrorCount { get; set; }
    public int ThumbsUpCount { get; set; }
    public int ThumbsDownCount { get; set; }

    public long InputTokensTotal { get; set; }
    public long OutputTokensTotal { get; set; }
    public long LatencyMsTotal { get; set; }

    public DateTimeOffset LastMessageAt { get; set; }
    public DateTimeOffset? DeletedAt { get; set; }
    public DateTimeOffset? ContentPurgedAt { get; set; }

    public ICollection<AssistantMessage> Messages { get; set; } = new List<AssistantMessage>();
}

/// <summary>
/// One message of a conversation. Content is append-only; only feedback changes.
/// Does not inherit BaseEntity (like <see cref="AiPracticeTurn"/>), so handlers set CreatedAt themselves.
/// Maps to DB table: assistant_messages
/// </summary>
public class AssistantMessage
{
    public long Id { get; set; }
    public long ConversationId { get; set; }
    public AssistantConversation Conversation { get; set; } = null!;

    public Guid? ClientMessageId { get; set; }
    public AssistantMessageRole Role { get; set; }
    public AssistantMessageKind Kind { get; set; }
    public string Content { get; set; } = string.Empty;
    public string? PayloadJson { get; set; }

    public string? Model { get; set; }
    public string? PromptVersion { get; set; }
    public string? ErrorCode { get; set; }
    public int? InputTokens { get; set; }
    public int? OutputTokens { get; set; }
    public int? LatencyMs { get; set; }

    public short? Feedback { get; set; }
    public DateTimeOffset? FeedbackAt { get; set; }

    public DateTimeOffset CreatedAt { get; set; }
}
