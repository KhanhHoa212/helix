using Helix.Application.Features.Lookups;
using MediatR;

namespace Helix.Application.Features.Lookups.Queries.GetDeviceOptions;

public class GetDeviceOptionsQueryHandler
    : IRequestHandler<GetDeviceOptionsQuery, IReadOnlyList<LookupOption>>
{
    public Task<IReadOnlyList<LookupOption>> Handle(
        GetDeviceOptionsQuery request,
        CancellationToken cancellationToken)
    {
        return Task.FromResult(LearningProfileLookups.DeviceOptions);
    }
}
