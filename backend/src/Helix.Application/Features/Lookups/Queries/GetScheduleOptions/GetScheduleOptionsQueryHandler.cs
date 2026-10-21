using Helix.Application.Features.Lookups;
using MediatR;

namespace Helix.Application.Features.Lookups.Queries.GetScheduleOptions;

public class GetScheduleOptionsQueryHandler
    : IRequestHandler<GetScheduleOptionsQuery, IReadOnlyList<ScheduleOption>>
{
    public Task<IReadOnlyList<ScheduleOption>> Handle(
        GetScheduleOptionsQuery request,
        CancellationToken cancellationToken)
    {
        return Task.FromResult(LearningProfileLookups.ScheduleOptions);
    }
}
