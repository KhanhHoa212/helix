using FluentValidation;
using Helix.Application.Common.Behaviors;
using Helix.Application.Features.Dashboard.DTOs;
using MediatR;
namespace Helix.Application.Features.Dashboard.Queries.GetMonitoringInsight;
public record GetMonitoringInsightQuery : MonitoringScope, IRequest<MonitoringInsightDto>, IMonitoringReadRequest
{
    public string Kind { get; init; } = "attendance";
    public int? SessionPageNumber { get; init; }
    public long? MentorId { get; init; }
    public GetMonitoringInsightQuery() { }
    internal GetMonitoringInsightQuery(MonitoringScope scope) : base(scope) { }
}
public class GetMonitoringInsightQueryValidator : MonitoringScopeValidator<GetMonitoringInsightQuery>
{
    public GetMonitoringInsightQueryValidator()
    {
        RuleFor(q => q.Kind).Must(k => k is "attendance" or "assignments" or "grades" or "teaching" or "attention");
        RuleFor(q => q.SessionPageNumber).InclusiveBetween(1, int.MaxValue / 100).When(q => q.SessionPageNumber.HasValue);
        RuleFor(q => q.MentorId).GreaterThan(0).When(q => q.MentorId.HasValue);
        RuleFor(q => q.Problem).Must(p => p == null || new[] { "All", "Absent", "Unrecorded", "Present", "Recorded", "MissingWork", "Submitted", "Returned", "LowScore", "AwaitingGrade", "Unreleased" }.Contains(p));
    }
}
