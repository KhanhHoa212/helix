using Helix.Application.Features.Assessments.DTOs;
using MediatR;

namespace Helix.Application.Features.Assessments.Queries.GetActiveAssessments;

public record GetActiveAssessmentsQuery : IRequest<IReadOnlyList<AssessmentDto>>;
