using Helix.Application.Features.Assessments.DTOs;
using MediatR;

namespace Helix.Application.Features.Assessments.Queries.GetMyResults;

public record GetMyResultsQuery : IRequest<IReadOnlyList<AttemptResultDto>>;
