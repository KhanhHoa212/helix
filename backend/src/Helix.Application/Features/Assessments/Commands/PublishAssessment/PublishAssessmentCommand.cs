using Helix.Application.Features.Assessments.DTOs;
using MediatR;

namespace Helix.Application.Features.Assessments.Commands.PublishAssessment;

public record PublishAssessmentCommand(long AssessmentId, DateTimeOffset ExpectedUpdatedAt) : IRequest<AssessmentDto>;
