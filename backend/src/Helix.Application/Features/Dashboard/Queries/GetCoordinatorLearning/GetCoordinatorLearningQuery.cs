using FluentValidation;
using Helix.Application.Common.Behaviors;
using Helix.Application.Features.Dashboard.DTOs;
using MediatR;

namespace Helix.Application.Features.Dashboard.Queries.GetCoordinatorLearning;

public record GetCoordinatorLearningQuery : MonitoringScope, IRequest<CoordinatorLearningDto>, IMonitoringReadRequest
{
    // Internal report paging only; HTTP callers always receive the complete read model.
    internal bool IncludeSummary { get; init; } = true;
    internal bool IncludeDashboard { get; init; } = true;
    public GetCoordinatorLearningQuery() { }
    internal GetCoordinatorLearningQuery(MonitoringScope scope) : base(scope) { }
}
public class GetCoordinatorLearningQueryValidator : MonitoringScopeValidator<GetCoordinatorLearningQuery>
{
    public GetCoordinatorLearningQueryValidator()
    {
        RuleFor(q => q.Problem).Must(p => MonitoringFilters.AllowsProblem("learning", p));
        RuleFor(q => q.Sort).Must(s => MonitoringFilters.AllowsSort("learning", s));
    }
}
