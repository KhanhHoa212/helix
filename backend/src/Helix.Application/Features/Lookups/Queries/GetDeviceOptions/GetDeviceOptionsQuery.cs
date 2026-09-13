using Helix.Application.Features.Lookups;
using MediatR;

namespace Helix.Application.Features.Lookups.Queries.GetDeviceOptions;

public record GetDeviceOptionsQuery : IRequest<IReadOnlyList<LookupOption>>;
