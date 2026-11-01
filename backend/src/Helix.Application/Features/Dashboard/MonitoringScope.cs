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
    public long? ClassId { get; init; }
    public long? StudentId { get; init; }
    public DateOnly? FromDate { get; init; }
    public DateOnly? ToDate { get; init; }
    public bool Overview { get; init; }
    public string? Search { get; init; }
    public string? Problem { get; init; }
    public string? Sort { get; init; }
    // Server-only audience state: never model-bound from HTTP parameters.
    internal bool IncludeFacetCounts { get; init; } = true;
    internal bool HopeAudience { get; init; }
    internal IQueryable<long>? AudienceStudents { get; init; }
    internal long[]? EvidenceStudentIds { get; init; }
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
        RuleFor(q => q.ClassId).GreaterThan(0).When(q => q.ClassId.HasValue);
        RuleFor(q => q.StudentId).GreaterThan(0).When(q => q.StudentId.HasValue);
        RuleFor(q => q.Weeks).Must(w => w is 4 or 8);
        RuleFor(q => q).Must(q => q.FromDate.HasValue == q.ToDate.HasValue)
            .WithMessage("Choose both period dates.").WithErrorCode("MONITORING_PERIOD_REQUIRED");
        RuleFor(q => q).Must(q => !q.FromDate.HasValue || q.ToDate >= q.FromDate && q.ToDate.Value.DayNumber - q.FromDate.Value.DayNumber <= 365)
            .WithMessage("Choose a valid period of no more than 366 days.").WithErrorCode("MONITORING_PERIOD_RANGE");
        RuleFor(q => q.Search).MaximumLength(200);
        RuleFor(q => q.Problem).Must(p => p == null || new[] { "Present", "Recorded", "Submitted", "Returned", "LowScore", "Attention", "All", "MissingMentor", "MissingPeriod", "NoSessions", "Full", "Unrecorded", "Absent", "MissingWork", "NoEvidence", "InProgressMissingSetup", "UpcomingMissingSetup", "MissingSetup", "InProgress", "Upcoming", "StatusReview", "PastEnd", "AwaitingGrade", "Unreleased" }.Contains(p));
        RuleFor(q => q.Sort).Must(p => p == null || new[] { "name", "absence", "missing", "unrecorded", "priority", "score" }.Contains(p));
        RuleFor(q => q.PageNumber).InclusiveBetween(1, int.MaxValue / 100);
        RuleFor(q => q.PageSize).InclusiveBetween(1, 100);
    }
}

internal static class MonitoringQueries
{
    public static IQueryable<Class> Classes(IApplicationDbContext context, MonitoringScope scope)
    {
        var rows = context.Classes.AsNoTracking().Where(c =>
            (!scope.ProgramId.HasValue || c.Course.ProgramId == scope.ProgramId)
            && (!scope.CourseId.HasValue || c.CourseId == scope.CourseId)
            && (!scope.ClassId.HasValue || c.Id == scope.ClassId));
        if (scope.AudienceStudents != null)
        {
            var allowed = scope.AudienceStudents;
            rows = rows.Where(c => context.Enrollments.Any(e => e.ClassId == c.Id && allowed.Contains(e.StudentId)));
        }
        return rows;
    }

    public static async Task<IQueryable<long>?> AuthorizeAsync(IApplicationDbContext db,
        Helix.Application.Contracts.Services.ICurrentUserService currentUser, MonitoringScope scope, CancellationToken ct)
    {
        var actor = await Helix.Application.Common.Security.CurrentActorResolver.GetRequiredAsync(db, currentUser, ct);
        var expected = scope.HopeAudience ? UserRole.HopeSchoolRepresentative : UserRole.Coordinator;
        if (actor.Role != expected) throw new Helix.Application.Common.Exceptions.ForbiddenAccessException("This monitoring audience is not available to this account.", "MONITORING_FORBIDDEN");
        return scope.HopeAudience ? db.ImportBatchRows.AsNoTracking()
            .Where(r => r.CreatedUserId != null && r.ImportBatch.Status == ImportBatchStatus.Approved)
            .Select(r => r.CreatedUserId!.Value).Distinct() : null;
    }

    public static IQueryable<Class> Operational(IQueryable<Class> classes) => classes.Where(c =>
        (c.Status == ClassStatus.Upcoming || c.Status == ClassStatus.InProgress)
        && c.Course.Status == CourseStatus.Active && c.Course.Program.Status == ProgramStatus.Active);

    public static async Task ValidateHierarchyAsync(IApplicationDbContext db, MonitoringScope scope, CancellationToken ct)
    {
        if (scope.CourseId.HasValue && scope.ProgramId.HasValue &&
            !await db.Courses.AsNoTracking().AnyAsync(c => c.Id == scope.CourseId && c.ProgramId == scope.ProgramId, ct)
            || scope.ClassId.HasValue && !await Classes(db, scope).AnyAsync(ct))
            throw new Helix.Application.Common.Exceptions.ValidationException("Scope", "The selected class or course is outside this scope.", "MONITORING_SCOPE_MISMATCH");
    }
}
