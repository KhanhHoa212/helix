using FluentValidation;
using Helix.Application.Features.Dashboard;
using MediatR;
namespace Helix.Application.Features.Dashboard.Reports;

public record CreateMonitoringReportCommand : MonitoringScope, IRequest<ReportPreview>
{
    public string View { get; init; } = "learning";
    public string Language { get; init; } = "en";
    public bool IncludeEvidence { get; init; }
    internal bool IsHope { get; init; }
    public CreateMonitoringReportCommand ForHope() => this with { IsHope = true };
}
public class CreateMonitoringReportValidator : MonitoringScopeValidator<CreateMonitoringReportCommand>
{
    public CreateMonitoringReportValidator()
    {
        RuleFor(q => q.View).Must(v => v is "operations" or "learning" or "students");
        RuleFor(q => q.View).NotEqual("operations").When(q => q.IsHope);
        RuleFor(q => q.Language).Must(v => v is "en" or "vi");
        RuleFor(q => q.Problem).Must((q, p) => MonitoringFilters.AllowsProblem(q.View, p));
        RuleFor(q => q.Sort).Must((q, s) => MonitoringFilters.AllowsSort(q.View, s));
    }
}
public class CreateMonitoringReportHandler(MonitoringReportService service) : IRequestHandler<CreateMonitoringReportCommand, ReportPreview>
{
    public Task<ReportPreview> Handle(CreateMonitoringReportCommand q, CancellationToken ct) => service.Create(q, q.View, q.Language, q.IncludeEvidence, q.IsHope, ct);
}
public record ReadMonitoringReportQuery : IRequest<object>
{
    public Guid Id { get; init; }
    public string? Table { get; init; }
    public int PageNumber { get; init; } = 1;
    public int PageSize { get; init; } = 20;
    public string? Format { get; init; }
    internal bool IsHope { get; init; }
    public ReadMonitoringReportQuery ForHope() => this with { IsHope = true };
}
public class ReadMonitoringReportValidator : AbstractValidator<ReadMonitoringReportQuery>
{
    public ReadMonitoringReportValidator()
    {
        RuleFor(q => q.Id).NotEmpty(); RuleFor(q => q.PageNumber).InclusiveBetween(1, 20000); RuleFor(q => q.PageSize).InclusiveBetween(1, 100);
        RuleFor(q => q.Table).MaximumLength(50); RuleFor(q => q.Format).Must(f => f == null || f is "xlsx" or "csv");
    }
}
public class ReadMonitoringReportHandler(MonitoringReportService service) : IRequestHandler<ReadMonitoringReportQuery, object>
{
    public async Task<object> Handle(ReadMonitoringReportQuery q, CancellationToken ct) => q.Format != null ? await service.Download(q.Id, q.IsHope, q.Format, ct) : await service.Get(q.Id, q.IsHope, q.Table, q.PageNumber, q.PageSize, ct);
}

public record GetMonitoringReportLimitsQuery(bool Hope = false) : IRequest<MonitoringReportLimits>;
public class GetMonitoringReportLimitsHandler(MonitoringReportService service) : IRequestHandler<GetMonitoringReportLimitsQuery, MonitoringReportLimits>
{
    public Task<MonitoringReportLimits> Handle(GetMonitoringReportLimitsQuery q, CancellationToken ct) => service.Limits(q.Hope, ct);
}
