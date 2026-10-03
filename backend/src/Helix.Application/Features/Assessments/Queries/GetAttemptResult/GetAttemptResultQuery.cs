using Helix.Application.Features.Assessments.DTOs;
using MediatR;

namespace Helix.Application.Features.Assessments.Queries.GetAttemptResult;

public record GetAttemptResultQuery(long AttemptId) : IRequest<AttemptResultDto>;
