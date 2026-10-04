using Helix.Application.Features.Assignments.DTOs;
using MediatR;

namespace Helix.Application.Features.Assignments.Commands.UpdateAssignmentDeadline;

public record UpdateAssignmentDeadlineCommand(
    long AssignmentId,
    DateTimeOffset NewDeadline,
    DateTimeOffset ExpectedUpdatedAt) : IRequest<AssignmentDto>;
