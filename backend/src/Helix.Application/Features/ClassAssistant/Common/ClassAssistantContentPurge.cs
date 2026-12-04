using Helix.Application.Contracts.Persistence;
using Helix.Domain.Entities;

namespace Helix.Application.Features.ClassAssistant.Common;

/// <summary>
/// The one way conversation content is removed, used by the delete button and by the retention job (which lives in
/// Infrastructure, so this is public). It removes content, never the summary row or its counters.
/// </summary>
public static class ClassAssistantContentPurge
{
    /// <summary>
    /// Removes the messages, title and current draft and stamps ContentPurgedAt. Only changes tracked data: the caller
    /// saves once, which also saves any audit row added to the same context.
    /// </summary>
    public static void Apply(IApplicationDbContext context, AssistantConversation conversation,
        IReadOnlyCollection<AssistantMessage> messages, DateTimeOffset now, bool markDeleted)
    {
        context.AssistantMessages.RemoveRange(messages);
        conversation.Title = null;
        conversation.CurrentDraftJson = null;
        conversation.ContentPurgedAt = now;
        if (markDeleted && conversation.DeletedAt is null) conversation.DeletedAt = now;
    }
}
