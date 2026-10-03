using MediatR;

namespace Helix.Application.Features.Assessments.Commands.DeleteAssessment;

public record DeleteAssessmentCommand(long AssessmentId) : IRequest;
