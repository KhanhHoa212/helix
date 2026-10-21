using Helix.Application.Features.Assignments.DTOs;
using MediatR;

namespace Helix.Application.Features.Assignments.Commands.ReopenAssignment;

public record ReopenAssignmentCommand(
    long AssignmentId,
    DateTimeOffset NewDeadline,
    DateTimeOffset ExpectedUpdatedAt) : IRequest<AssignmentDto>;
