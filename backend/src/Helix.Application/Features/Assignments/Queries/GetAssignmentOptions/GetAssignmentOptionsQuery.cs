using Helix.Application.Features.Assignments.DTOs;
using MediatR;

namespace Helix.Application.Features.Assignments.Queries.GetAssignmentOptions;

public record GetAssignmentOptionsQuery : IRequest<AssignmentOptionsDto>;
