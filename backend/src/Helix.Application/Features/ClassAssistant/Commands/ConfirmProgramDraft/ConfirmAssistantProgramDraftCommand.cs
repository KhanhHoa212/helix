using Helix.Application.Common.Security;
using Helix.Application.Features.ClassAssistant.DTOs;
using MediatR;

namespace Helix.Application.Features.ClassAssistant.Commands.ConfirmProgramDraft;

/// <summary>
/// The only way the assistant writes a program. It uses the draft stored in the database, never one sent by the client.
/// </summary>
public sealed record ConfirmAssistantProgramDraftCommand(long ConversationId, DateTimeOffset ExpectedVersion, string Language)
    : IRequest<ClassAssistantCreatedResultDto>, IAuditableCommand
{
    public string AuditAction => "Program.Created";
    public string AuditEntityType => "Program";
    public string? AuditEntityId => null;
    public string AuditDetails => $"Created via AI assistant, conversation #{ConversationId}.";
}
