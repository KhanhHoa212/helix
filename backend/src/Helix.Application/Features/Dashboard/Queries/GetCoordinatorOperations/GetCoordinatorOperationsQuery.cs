using Helix.Application.Features.Dashboard.DTOs;
using MediatR;

namespace Helix.Application.Features.Dashboard.Queries.GetCoordinatorOperations;

public record GetCoordinatorOperationsQuery : MonitoringScope, IRequest<CoordinatorOperationsDto>;
public class GetCoordinatorOperationsQueryValidator : MonitoringScopeValidator<GetCoordinatorOperationsQuery>;
