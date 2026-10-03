using Helix.Application.Common.Responses;
using Helix.Application.Features.Assessments.DTOs;
using Helix.Domain.Enums;
using MediatR;

namespace Helix.Application.Features.Assessments.Queries.GetAssessments;

public record GetAssessmentsQuery(
    AssessmentPurpose? Purpose,
    AssessmentStatus? Status,
    int PageNumber = 1,
    int PageSize = 20,
    long? ProgramId = null) : IRequest<PagedResponse<AssessmentDto>>;
