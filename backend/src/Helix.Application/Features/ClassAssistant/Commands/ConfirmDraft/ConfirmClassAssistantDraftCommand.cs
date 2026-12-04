using Helix.Application.Common.Security;
using Helix.Application.Features.ClassAssistant.DTOs;
using MediatR;

namespace Helix.Application.Features.ClassAssistant.Commands.ConfirmDraft;

/// <summary>
/// The only way the assistant writes a class. It uses the draft stored in the database, never one sent by the client.
/// </summary>
public sealed record ConfirmClassAssistantDraftCommand(long ConversationId, DateTimeOffset ExpectedVersion, string Language)
    : IRequest<ClassAssistantConfirmResultDto>, IAuditableCommand
{
    public string AuditAction => "Class.Created";
    public string AuditEntityType => "Class";
    public string? AuditEntityId => null;
    public string AuditDetails => $"Created via AI assistant, conversation #{ConversationId}.";
}
