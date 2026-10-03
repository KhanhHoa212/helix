using MediatR;

namespace Helix.Application.Features.Assessments.Commands.StartAttempt;

public record StartAttemptCommand(long AssessmentId) : IRequest<StartAttemptResult>;

public record StartAttemptResult(long AttemptId, short AttemptNumber, DateTimeOffset StartedAt, DateTimeOffset ExpiresAt);
