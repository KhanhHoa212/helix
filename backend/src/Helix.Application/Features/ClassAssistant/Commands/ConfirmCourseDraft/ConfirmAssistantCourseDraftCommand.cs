using Helix.Application.Common.Security;
using Helix.Application.Features.ClassAssistant.DTOs;
using MediatR;

namespace Helix.Application.Features.ClassAssistant.Commands.ConfirmCourseDraft;

/// <summary>
/// The only way the assistant writes a course. It uses the draft stored in the database, never one sent by the client.
/// </summary>
public sealed record ConfirmAssistantCourseDraftCommand(long ConversationId, DateTimeOffset ExpectedVersion, string Language)
    : IRequest<ClassAssistantCreatedResultDto>, IAuditableCommand
{
    public string AuditAction => "Course.Created";
    public string AuditEntityType => "Course";
    public string? AuditEntityId => null;
    public string AuditDetails => $"Created via AI assistant, conversation #{ConversationId}.";
}
