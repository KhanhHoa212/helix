using Helix.Application.Common.Security;
using Helix.Application.Features.Assignments.DTOs;
using Helix.Domain.Enums;
using MediatR;

namespace Helix.Application.Features.Assignments.Commands.ChangeAssignmentStatus;

public record ChangeAssignmentStatusCommand(
    long AssignmentId,
    AssignmentStatus Status,
    DateTimeOffset ExpectedUpdatedAt) : IRequest<AssignmentDto>, IAuditableCommand
{
    public string AuditAction => "Assignment.StatusChanged";
    public string AuditEntityType => "Class";
    public string? AuditEntityId => null;
}
