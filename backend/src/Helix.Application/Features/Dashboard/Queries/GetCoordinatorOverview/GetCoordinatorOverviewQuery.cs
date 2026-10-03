using Helix.Application.Features.Dashboard.DTOs;
using MediatR;

namespace Helix.Application.Features.Dashboard.Queries.GetCoordinatorOverview;

public record GetCoordinatorOverviewQuery : IRequest<CoordinatorOverviewDto>;
