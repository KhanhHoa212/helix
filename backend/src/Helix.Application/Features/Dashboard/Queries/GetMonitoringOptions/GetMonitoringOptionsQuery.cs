using Helix.Application.Common.Behaviors;
using Helix.Application.Common.Responses;
using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Domain.Enums;
using FluentValidation;
using MediatR;
using Microsoft.EntityFrameworkCore;
namespace Helix.Application.Features.Dashboard.Queries.GetMonitoringOptions;

public record MonitoringOptionDto(long Id, string Name, string? Detail = null);
internal class MonitoringOptionRow { public long Id { get; init; } public string Name { get; init; } = ""; public string? Detail { get; init; } }
public record GetMonitoringOptionsQuery : MonitoringScope, IRequest<PagedResponse<MonitoringOptionDto>>, IMonitoringReadRequest
{
    public GetMonitoringOptionsQuery() { }
    internal GetMonitoringOptionsQuery(MonitoringScope scope) : base(scope) { }

    public string Kind { get; init; } = "program";
    public long? SelectedId { get; init; }
}
public class GetMonitoringOptionsQueryValidator : MonitoringScopeValidator<GetMonitoringOptionsQuery>
{
    public GetMonitoringOptionsQueryValidator() { RuleFor(q => q.Kind).Must(k => k is "program" or "course" or "class"); RuleFor(q => q.SelectedId).GreaterThan(0).When(q => q.SelectedId.HasValue); }
}
public class GetMonitoringOptionsQueryHandler(IApplicationDbContext db, ICurrentUserService currentUser)
    : IRequestHandler<GetMonitoringOptionsQuery, PagedResponse<MonitoringOptionDto>>
{
    public async Task<PagedResponse<MonitoringOptionDto>> Handle(GetMonitoringOptionsQuery q, CancellationToken ct)
    {
        q = q with { AudienceStudents = await MonitoringQueries.AuthorizeAsync(db, currentUser, q, ct) };
        var classScope = MonitoringQueries.Classes(db, q);
        IQueryable<MonitoringOptionRow> rows = q.Kind switch
        {
            "program" => db.Programs.AsNoTracking().Where(p => !q.HopeAudience || classScope.Any(c => c.Course.ProgramId == p.Id)).Select(p => new MonitoringOptionRow { Id = p.Id, Name = p.Name }),
            "course" => db.Courses.AsNoTracking().Where(c => (!q.ProgramId.HasValue || c.ProgramId == q.ProgramId) && (!q.HopeAudience || classScope.Any(k => k.CourseId == c.Id))).Select(c => new MonitoringOptionRow { Id = c.Id, Name = c.Name, Detail = c.Program.Name }),
            _ => classScope.Select(c => new MonitoringOptionRow { Id = c.Id, Name = c.Name, Detail = c.Course.Name + " · " + c.Course.Program.Name })
        };
        if (q.SelectedId.HasValue) rows = rows.Where(r => r.Id == q.SelectedId);
        if (!string.IsNullOrWhiteSpace(q.Search)) { var term = q.Search.Trim().ToLower(); rows = rows.Where(r => r.Name.ToLower().Contains(term)); }
        var count = await rows.CountAsync(ct);
        var items = await rows.OrderBy(r => r.Name).ThenBy(r => r.Id).Skip((q.PageNumber - 1) * q.PageSize).Take(q.PageSize).Select(r => new MonitoringOptionDto(r.Id, r.Name, r.Detail)).ToListAsync(ct);
        return new() { Items = items, TotalCount = count, PageNumber = q.PageNumber, PageSize = q.PageSize };
    }
}
