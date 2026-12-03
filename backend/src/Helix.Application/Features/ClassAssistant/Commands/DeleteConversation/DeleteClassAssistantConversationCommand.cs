using Helix.Application.Common.Security;
using MediatR;

namespace Helix.Application.Features.ClassAssistant.Commands.DeleteConversation;

/// <summary>Permanently deletes the content of the caller's conversation. The audit row never holds any content.</summary>
public sealed record DeleteClassAssistantConversationCommand(long Id) : IRequest<Unit>, IAuditableCommand
{
    public string AuditAction => "ClassAssistant.ConversationDeleted";
    public string AuditEntityType => "AssistantConversation";
    public string? AuditEntityId => Id.ToString();
    public string? AuditDetails => null;
}
