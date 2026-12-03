using Helix.Application.Features.ClassAssistant.DTOs;
using MediatR;

namespace Helix.Application.Features.ClassAssistant.Commands.SendMessage;

/// <summary>
/// One chat turn. <paramref name="ClientMessageId"/> makes it idempotent: sending the same id again is a retry,
/// never a second message.
/// </summary>
public sealed record SendClassAssistantMessageCommand(long? ConversationId, Guid ClientMessageId, string Text, string Language)
    : IRequest<ClassAssistantTurnDto>;
