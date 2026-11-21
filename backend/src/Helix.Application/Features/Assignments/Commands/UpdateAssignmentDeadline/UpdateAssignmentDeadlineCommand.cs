using Helix.Application.Common.Security;
using Helix.Application.Features.Assignments.DTOs;
using MediatR;

namespace Helix.Application.Features.Assignments.Commands.UpdateAssignmentDeadline;

public record UpdateAssignmentDeadlineCommand(
    long AssignmentId,
    DateTimeOffset NewDeadline,
    DateTimeOffset ExpectedUpdatedAt) : IRequest<AssignmentDto>, IAuditableCommand
{
    public string AuditAction => "Assignment.DeadlineChanged";
    public string AuditEntityType => "Class";
    public string? AuditEntityId => null;
}
