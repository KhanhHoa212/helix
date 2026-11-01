using FluentValidation;
using Helix.Application.Common.Behaviors;
using Helix.Application.Features.Dashboard.DTOs;
using MediatR;

namespace Helix.Application.Features.Dashboard.Queries.GetCoordinatorStudentEvidence;

public record GetCoordinatorStudentEvidenceQuery : MonitoringScope, IRequest<CoordinatorStudentEvidenceDto>, IMonitoringReadRequest
{
    public GetCoordinatorStudentEvidenceQuery() { }
    internal GetCoordinatorStudentEvidenceQuery(MonitoringScope scope) : base(scope) { }
}
public class GetCoordinatorStudentEvidenceQueryValidator : MonitoringScopeValidator<GetCoordinatorStudentEvidenceQuery>
{
    public GetCoordinatorStudentEvidenceQueryValidator()
    {
        RuleFor(q => q.Problem).Must(p => MonitoringFilters.AllowsProblem("students", p));
        RuleFor(q => q.Sort).Must(s => MonitoringFilters.AllowsSort("students", s));
    }
}
