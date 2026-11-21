using Helix.Application.Common.Security;
using Helix.Application.Features.Classes.DTOs;
using MediatR;

namespace Helix.Application.Features.Classes.Commands.RemoveMentor;

public record RemoveMentorFromClassCommand(long ClassId) : IRequest<ClassDto>, IAuditableCommand
{
    public string AuditAction => "Class.MentorRemoved";
    public string AuditEntityType => "Class";
    public string AuditEntityId => ClassId.ToString();
}
