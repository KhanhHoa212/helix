using FluentValidation;
using Helix.Application.Common.Behaviors;
using Helix.Application.Features.Dashboard.DTOs;
using MediatR;

namespace Helix.Application.Features.Dashboard.Queries.GetCoordinatorOperations;

public record GetCoordinatorOperationsQuery : MonitoringScope, IRequest<CoordinatorOperationsDto>, IMonitoringReadRequest
{
    public GetCoordinatorOperationsQuery() { }
    internal GetCoordinatorOperationsQuery(MonitoringScope scope) : base(scope) { }
}
public class GetCoordinatorOperationsQueryValidator : MonitoringScopeValidator<GetCoordinatorOperationsQuery>
{
    public GetCoordinatorOperationsQueryValidator()
    {
        RuleFor(q => q.Problem).Must(p => MonitoringFilters.AllowsProblem("operations", p));
        RuleFor(q => q.Sort).Must(s => MonitoringFilters.AllowsSort("operations", s));
    }
}
