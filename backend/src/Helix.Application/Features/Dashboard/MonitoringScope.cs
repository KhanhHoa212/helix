using FluentValidation;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.HopeSchool;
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
    /// <summary>Classes in the program/course scope; with <paramref name="mentorId"/>, only the classes that mentor teaches.</summary>
    public static IQueryable<Class> Classes(IApplicationDbContext context, MonitoringScope scope, long? mentorId = null) =>
        context.Classes.AsNoTracking().Where(c =>
            (!scope.ProgramId.HasValue || c.Course.ProgramId == scope.ProgramId)
            && (!scope.CourseId.HasValue || c.CourseId == scope.CourseId)
            && (!mentorId.HasValue || c.MentorId == mentorId));

    /// <summary>
    /// Learning evidence is read by coordinators (every class), mentors (only their own classes) and Hope School
    /// representatives (the classes Hope School may open, Hope School students only). Throws for any other role.
    /// </summary>
    public static LearningView LearningReader(Helix.Application.Common.Security.AuthenticatedActor actor) => actor.Role switch
    {
        UserRole.Coordinator => new(null, false),
        UserRole.Mentor => new(actor.Id, false),
        UserRole.HopeSchoolRepresentative => new(null, true),
        _ => throw new Helix.Application.Common.Exceptions.ForbiddenAccessException("Only coordinators, mentors and Hope School representatives can view learning monitoring."),
    };

    /// <summary>Classes in the scope that the reader may see.</summary>
    public static IQueryable<Class> LearningClasses(IApplicationDbContext context, MonitoringScope scope, LearningView view)
    {
        var classes = Classes(context, scope, view.MentorId);
        if (!view.HopeSchoolOnly) return classes;
        var visible = HopeSchoolClassAccess.VisibleClassIds(context);
        return classes.Where(c => visible.Contains(c.Id));
    }

    /// <summary>Hope School students when the reader is Hope School; null means every student of the classes.</summary>
    public static IQueryable<long>? LearningStudents(IApplicationDbContext context, LearningView view) =>
        view.HopeSchoolOnly ? HopeSchoolStudentScope.StudentIds(context) : null;

    public static IQueryable<Class> Operational(IQueryable<Class> classes) => classes.Where(c =>
        (c.Status == ClassStatus.Upcoming || c.Status == ClassStatus.InProgress)
        && c.Course.Status == CourseStatus.Active && c.Course.Program.Status == ProgramStatus.Active);
}

/// <summary>What a learning reader sees: one mentor's classes, or only Hope School classes and students.</summary>
internal sealed record LearningView(long? MentorId, bool HopeSchoolOnly);
