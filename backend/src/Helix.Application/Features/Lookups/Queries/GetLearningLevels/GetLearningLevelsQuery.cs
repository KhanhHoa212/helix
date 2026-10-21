using Helix.Application.Features.Lookups;
using MediatR;

namespace Helix.Application.Features.Lookups.Queries.GetLearningLevels;

public record GetLearningLevelsQuery : IRequest<IReadOnlyList<LearningLevelOption>>;
