using Helix.Application.Features.Assessments.DTOs;
using MediatR;

namespace Helix.Application.Features.Assessments.Commands.UpdateAssessment;

public record UpdateAssessmentCommand(
    long AssessmentId,
    string Title,
    string? Description,
    int TimeLimitMinutes,
    decimal ElementaryThreshold,
    decimal IntermediateThreshold,
    DateTimeOffset? Deadline,
    DateTimeOffset ExpectedUpdatedAt) : IRequest<AssessmentDto>;
