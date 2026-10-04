using Helix.Application.Features.Assessments.DTOs;
using MediatR;

namespace Helix.Application.Features.Assessments.Queries.GetAssessmentDetail;

public record GetAssessmentDetailQuery(long AssessmentId) : IRequest<AssessmentDetailDto>;
