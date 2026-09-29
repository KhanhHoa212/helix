using Helix.Application.Common.Responses;
using Helix.Application.Features.Assignments.DTOs;
using Helix.Domain.Enums;
using MediatR;

namespace Helix.Application.Features.Assignments.Queries.GetAssignments;

public record GetAssignmentsQuery(
    long? ClassId = null,
    AssignmentStatus? Status = null,
    int PageNumber = 1,
    int PageSize = 20,
    long? AssignmentId = null) : IRequest<PagedResponse<AssignmentDto>>;
