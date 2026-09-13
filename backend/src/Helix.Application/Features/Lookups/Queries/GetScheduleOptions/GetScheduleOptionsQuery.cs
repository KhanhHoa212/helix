using Helix.Application.Features.Lookups;
using MediatR;

namespace Helix.Application.Features.Lookups.Queries.GetScheduleOptions;

public record GetScheduleOptionsQuery : IRequest<IReadOnlyList<ScheduleOption>>;
