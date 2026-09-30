using Helix.Application.Common.Responses;
using Helix.Application.Features.Enrollments.DTOs;
using Helix.Domain.Enums;
using MediatR;

namespace Helix.Application.Features.Enrollments.Queries.GetClassEnrollments;

public record GetClassEnrollmentsQuery(
    long ClassId,
    int PageNumber = 1,
    int PageSize = 20,
    EnrollmentStatus? Status = null,
    string? SearchTerm = null
) : IRequest<PagedResponse<ClassEnrollmentDto>>;
