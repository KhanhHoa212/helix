using Helix.Application.Features.Assessments.DTOs;
using MediatR;

namespace Helix.Application.Features.Assessments.Commands.SubmitAttempt;

public record SubmitAttemptCommand(long AttemptId) : IRequest<AttemptResultDto>;
