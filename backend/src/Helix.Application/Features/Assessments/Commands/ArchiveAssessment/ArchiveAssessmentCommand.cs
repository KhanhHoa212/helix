using Helix.Application.Features.Assessments.DTOs;
using MediatR;

namespace Helix.Application.Features.Assessments.Commands.ArchiveAssessment;

public record ArchiveAssessmentCommand(long AssessmentId, DateTimeOffset ExpectedUpdatedAt) : IRequest<AssessmentDto>;
