using Helix.Application.Features.ClassAssistant.DTOs;
using MediatR;

namespace Helix.Application.Features.ClassAssistant.Commands.UpdateDraft;

public sealed record UpdateClassAssistantDraftCommand(
    long ConversationId,
    DateTimeOffset ExpectedVersion,
    string Language,
    ClassAssistantDraftEdit Edit) : IRequest<ClassAssistantDraftUpdatedDto>;
