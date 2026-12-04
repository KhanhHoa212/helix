using System.Text.Json;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.ClassAssistant.Drafts;
using Helix.Application.Features.ClassAssistant.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.ClassAssistant.Common;

internal static class ClassAssistantConversations
{
    /// <summary>
    /// The caller's own conversation, tracked for update. A missing, foreign, deleted or purged one is NotFound,
    /// so another user cannot learn that it exists.
    /// </summary>
    public static async Task<AssistantConversation> GetOwnedAsync(
        IApplicationDbContext context, long conversationId, long userId, CancellationToken ct) =>
        await context.AssistantConversations.FirstOrDefaultAsync(c => c.Id == conversationId && c.UserId == userId
            && c.DeletedAt == null && c.ContentPurgedAt == null, ct)
        ?? throw new NotFoundException(nameof(AssistantConversation), conversationId);

    public static ClassAssistantDraft ReadDraft(AssistantConversation conversation) => ReadDraft(conversation.CurrentDraftJson);

    public static ClassAssistantDraft ReadDraft(string? draftJson)
    {
        if (string.IsNullOrWhiteSpace(draftJson)) return ClassAssistantDraft.Empty;
        try
        {
            return JsonSerializer.Deserialize<ClassAssistantDraft>(draftJson, ClassAssistantJson.Options)
                ?? ClassAssistantDraft.Empty;
        }
        catch (JsonException)
        {
            return ClassAssistantDraft.Empty;
        }
    }

    public static string WriteDraft(ClassAssistantDraft draft) => JsonSerializer.Serialize(draft, ClassAssistantJson.Options);

    public static ClassAssistantMessageDto ToDto(AssistantMessage message)
    {
        ClassAssistantPayloadDto? payload = null;
        ClassCreatedPayloadDto? created = null;
        CreatedItemPayloadDto? createdItem = null;
        if (!string.IsNullOrWhiteSpace(message.PayloadJson))
        {
            try
            {
                if (message.Kind == AssistantMessageKind.ClassCreated)
                    created = JsonSerializer.Deserialize<ClassCreatedPayloadDto>(message.PayloadJson, ClassAssistantJson.Options);
                else if (message.Kind is AssistantMessageKind.ProgramCreated or AssistantMessageKind.CourseCreated)
                    createdItem = JsonSerializer.Deserialize<CreatedItemPayloadDto>(message.PayloadJson, ClassAssistantJson.Options);
                else
                    payload = JsonSerializer.Deserialize<ClassAssistantPayloadDto>(message.PayloadJson, ClassAssistantJson.Options);
            }
            catch (JsonException)
            {
                // An unreadable payload only costs the buttons; the text still shows.
            }
        }
        return new ClassAssistantMessageDto(message.Id, message.Role, message.Kind, message.Content, payload, created,
            message.Feedback, message.CreatedAt, message.ClientMessageId, createdItem);
    }
}
