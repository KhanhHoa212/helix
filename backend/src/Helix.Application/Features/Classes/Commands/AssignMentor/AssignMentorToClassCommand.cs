using Helix.Application.Common.Security;
using Helix.Application.Features.Classes.DTOs;
using MediatR;

namespace Helix.Application.Features.Classes.Commands.AssignMentor;

public record AssignMentorToClassCommand(long ClassId, long MentorId) : IRequest<ClassDto>, IAuditableCommand
{
    public string AuditAction => "Class.MentorAssigned";
    public string AuditEntityType => "Class";
    public string AuditEntityId => ClassId.ToString();
    public string AuditDetails => $"Mentor #{MentorId}";
}
