using Helix.Application.Features.Lookups;
using MediatR;

namespace Helix.Application.Features.Lookups.Queries.GetLearningLevels;

public class GetLearningLevelsQueryHandler
    : IRequestHandler<GetLearningLevelsQuery, IReadOnlyList<LearningLevelOption>>
{
    public Task<IReadOnlyList<LearningLevelOption>> Handle(
        GetLearningLevelsQuery request,
        CancellationToken cancellationToken)
    {
        return Task.FromResult(LearningProfileLookups.LearningLevels);
    }
}
