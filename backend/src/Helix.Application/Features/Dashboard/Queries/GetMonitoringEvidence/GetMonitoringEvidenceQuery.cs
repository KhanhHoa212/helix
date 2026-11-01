using Helix.Application.Common.Behaviors;
using Helix.Application.Features.Dashboard.DTOs;
using MediatR;
using FluentValidation;
namespace Helix.Application.Features.Dashboard.Queries.GetMonitoringEvidence;

public record GetMonitoringEvidenceQuery : MonitoringScope, IRequest<MonitoringEvidenceDto>, IMonitoringReadRequest
{
    public GetMonitoringEvidenceQuery() { }
    internal GetMonitoringEvidenceQuery(MonitoringScope scope) : base(scope) { }

    public long? SessionId { get; init; }
    public string Kind { get; init; } = "attendance";
}
public class GetMonitoringEvidenceQueryValidator : MonitoringScopeValidator<GetMonitoringEvidenceQuery>
{
    public GetMonitoringEvidenceQueryValidator()
    {
        RuleFor(q => q.ClassId).NotNull();
        RuleFor(q => q.SessionId).GreaterThan(0).When(q => q.SessionId.HasValue);
        RuleFor(q => q.Kind).Equal("attendance").When(q => q.SessionId.HasValue);
        RuleFor(q => q.Kind).Must(k => k is "attendance" or "assignments");
    }
}
