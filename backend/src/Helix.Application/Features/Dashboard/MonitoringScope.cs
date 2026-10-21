using FluentValidation;
using Helix.Application.Contracts.Persistence;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Dashboard;

public record MonitoringScope
{
    public long? ProgramId { get; init; }
    public long? CourseId { get; init; }
    public int Weeks { get; init; } = 8;
    public int PageNumber { get; init; } = 1;
    public int PageSize { get; init; } = 20;
}

public class MonitoringScopeValidator<T> : AbstractValidator<T> where T : MonitoringScope
{
    public MonitoringScopeValidator()
    {
        RuleFor(q => q.ProgramId).GreaterThan(0).When(q => q.ProgramId.HasValue);
        RuleFor(q => q.CourseId).GreaterThan(0).When(q => q.CourseId.HasValue);
        RuleFor(q => q.Weeks).Must(weeks => weeks is 4 or 8);
        RuleFor(q => q.PageNumber).InclusiveBetween(1, int.MaxValue / 100);
        RuleFor(q => q.PageSize).InclusiveBetween(1, 100);
    }
}

internal static class MonitoringQueries
{
    public static IQueryable<Class> Classes(IApplicationDbContext context, MonitoringScope scope) =>
        context.Classes.AsNoTracking().Where(c =>
            (!scope.ProgramId.HasValue || c.Course.ProgramId == scope.ProgramId)
            && (!scope.CourseId.HasValue || c.CourseId == scope.CourseId));

    public static IQueryable<Class> Operational(IQueryable<Class> classes) => classes.Where(c =>
        (c.Status == ClassStatus.Upcoming || c.Status == ClassStatus.InProgress)
        && c.Course.Status == CourseStatus.Active && c.Course.Program.Status == ProgramStatus.Active);
}
