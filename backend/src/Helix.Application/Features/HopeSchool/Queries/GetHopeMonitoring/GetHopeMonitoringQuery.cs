using FluentValidation;
using Helix.Application.Common.Behaviors;
using Helix.Application.Features.Dashboard;
using Helix.Application.Features.Dashboard.Queries.GetCoordinatorLearning;
using Helix.Application.Features.Dashboard.Queries.GetCoordinatorStudentEvidence;
using Helix.Application.Features.Dashboard.Queries.GetMonitoringEvidence;
using Helix.Application.Features.Dashboard.Queries.GetMonitoringOptions;
using MediatR;
namespace Helix.Application.Features.HopeSchool.Queries.GetHopeMonitoring;

public record GetHopeMonitoringQuery : MonitoringScope, IRequest<object>, IMonitoringReadRequest
{
    public string View { get; init; } = "learning";
    public string Kind { get; init; } = "program";
    public long? SessionId { get; init; }
    public int? SessionPageNumber { get; init; }
    public long? MentorId { get; init; }
    public long? SelectedId { get; init; }
}
public class GetHopeMonitoringQueryValidator : MonitoringScopeValidator<GetHopeMonitoringQuery>
{
    public GetHopeMonitoringQueryValidator()
    {
        RuleFor(q => q.SessionId).GreaterThan(0).When(q => q.SessionId.HasValue);
        RuleFor(q => q.Kind).Equal("attendance").When(q => q.View == "evidence" && q.SessionId.HasValue);
        RuleFor(q => q.SessionPageNumber).InclusiveBetween(1, int.MaxValue / 100).When(q => q.SessionPageNumber.HasValue);
        RuleFor(q => q.MentorId).GreaterThan(0).When(q => q.MentorId.HasValue);
        RuleFor(q => q.View).Must(v => v is "learning" or "students" or "evidence" or "options" or "insights");
        RuleFor(q => q.Problem).Must((q, p) => MonitoringFilters.AllowsProblem(q.View, p)).When(q => q.View is "learning" or "students");
        RuleFor(q => q.Sort).Must((q, s) => MonitoringFilters.AllowsSort(q.View, s)).When(q => q.View is "learning" or "students");
        RuleFor(q => q.Kind).Must(k => k is "attendance" or "assignments" or "grades" or "teaching" or "attention").When(q => q.View == "insights");
        RuleFor(q => q.ClassId).NotNull().When(q => q.View == "evidence");
        RuleFor(q => q.Kind).Must(k => k is "attendance" or "assignments").When(q => q.View == "evidence");
        RuleFor(q => q.Kind).Must(k => k is "program" or "course" or "class").When(q => q.View == "options");
    }
}
public class GetHopeMonitoringQueryHandler(IMediator mediator) : IRequestHandler<GetHopeMonitoringQuery, object>
{
    public async Task<object> Handle(GetHopeMonitoringQuery q, CancellationToken ct) => q.View switch
    {
        "insights" => await mediator.Send(new Helix.Application.Features.Dashboard.Queries.GetMonitoringInsight.GetMonitoringInsightQuery(q) { HopeAudience = true, Kind = q.Kind, MentorId = q.MentorId, SessionPageNumber = q.SessionPageNumber }, ct),
        "learning" => await mediator.Send(new GetCoordinatorLearningQuery(q) { HopeAudience = true }, ct),
        "students" => await mediator.Send(new GetCoordinatorStudentEvidenceQuery(q) { HopeAudience = true }, ct),
        "evidence" => await mediator.Send(new GetMonitoringEvidenceQuery(q) { HopeAudience = true, Kind = q.Kind, SessionId = q.SessionId }, ct),
        _ => await mediator.Send(new GetMonitoringOptionsQuery(q) { HopeAudience = true, Kind = q.Kind, SelectedId = q.SelectedId }, ct)
    };
}
