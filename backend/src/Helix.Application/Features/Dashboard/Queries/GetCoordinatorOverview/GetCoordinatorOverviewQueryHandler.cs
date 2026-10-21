using System.Linq.Expressions;
using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Dashboard.DTOs;
using Helix.Application.Features.Classes.Common;
using Helix.Application.Features.Sessions;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Dashboard.Queries.GetCoordinatorOverview;

public class GetCoordinatorOverviewQueryHandler(
    IApplicationDbContext context,
    ICurrentUserService currentUser,
    IDateTimeService clock) : IRequestHandler<GetCoordinatorOverviewQuery, CoordinatorOverviewDto>
{
    public async Task<CoordinatorOverviewDto> Handle(GetCoordinatorOverviewQuery request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(context, currentUser, cancellationToken);
        if (actor.Role != UserRole.Coordinator)
            throw new ForbiddenAccessException("Only coordinators can view this overview.");

        var asOf = clock.UtcNow;
        var today = DateOnly.FromDateTime(SessionJoinWindow.LocalNow(asOf));
        var time = TimeOnly.FromDateTime(SessionJoinWindow.LocalNow(asOf));
        var weekStart = today.AddDays(-(((int)today.DayOfWeek + 6) % 7));
        var weekEnd = weekStart.AddDays(6);
        var programs = context.Programs.AsNoTracking();
        var currentClasses = context.Classes.AsNoTracking()
            .Where(c => (c.Status == ClassStatus.Upcoming || c.Status == ClassStatus.InProgress)
                && c.Course.Status == CourseStatus.Active
                && (c.Course.Program.Status == ProgramStatus.Active || c.Course.Program.Status == ProgramStatus.Draft));
        var operationalClasses = MonitoringQueries.Operational(currentClasses);
        // Match parent summaries: structured slots or legacy schedule text is configured.
        // Collection Count is not SQL-translatable because ScheduleSlots is text-converted.
        var needsSetup = ClassSetupIssues.Filter(currentClasses, ClassSetupIssueFilter.All);
        var weeklySessions = context.Sessions.AsNoTracking()
            .Where(s => s.Status != SessionStatus.Cancelled
                && operationalClasses.Select(c => c.Id).Contains(s.ClassId)
                && s.SessionDate >= weekStart && s.SessionDate <= weekEnd);

        var programCounts = await programs.GroupBy(p => 1).Select(group => new
        {
            Total = group.Count(),
            Active = group.Count(p => p.Status == ProgramStatus.Active),
            Draft = group.Count(p => p.Status == ProgramStatus.Draft)
        }).SingleOrDefaultAsync(cancellationToken);
        var activePrograms = programCounts?.Active ?? 0;
        var draftPrograms = programCounts?.Draft ?? 0;
        var classCount = await operationalClasses.CountAsync(cancellationToken);
        var assignedClasses = await operationalClasses.CountAsync(c => c.Mentor != null
            && c.Mentor.Role == UserRole.Mentor && c.Mentor.Status == UserStatus.Active, cancellationToken);
        // Count distinct classes needing setup, not the sum of potentially overlapping issues.
        var issueCount = await needsSetup.CountAsync(cancellationToken);
        // Draft program templates are preparation work, not delivery attention.
        // Keep them in the setup total so their configuration gaps are not hidden.
        var preparationClasses = needsSetup.Where(c => c.Course.Program.Status == ProgramStatus.Draft);
        var preparationCount = await preparationClasses.CountAsync(cancellationToken);
        var attentionClasses = ClassSetupIssues.Operational(currentClasses);
        var attentionCounts = new ClassSetupIssueCountsDto(
            issueCount - preparationCount,
            await ClassSetupIssues.Filter(attentionClasses, ClassSetupIssueFilter.Mentor).CountAsync(cancellationToken),
            await ClassSetupIssues.Filter(attentionClasses, ClassSetupIssueFilter.Schedule).CountAsync(cancellationToken),
            await ClassSetupIssues.Filter(attentionClasses, ClassSetupIssueFilter.Period).CountAsync(cancellationToken));
        var dailyCounts = await weeklySessions.GroupBy(s => s.SessionDate)
            .Select(group => new DailySessionCountDto(group.Key, group.Count()))
            .ToListAsync(cancellationToken);
        var weeklyActivity = Enumerable.Range(0, 7).Select(offset =>
        {
            var date = weekStart.AddDays(offset);
            return new DailySessionCountDto(date, dailyCounts.FirstOrDefault(day => day.Date == date)?.Sessions ?? 0);
        }).ToList();

        var enrollmentSeats = await context.Enrollments.AsNoTracking()
            .CountAsync(e => e.Status == EnrollmentStatus.Active && operationalClasses.Select(c => c.Id).Contains(e.ClassId), cancellationToken);
        List<ProgramEnrollmentDto> enrollmentMix = [];
        List<ProgramPulseDto> pulse = [];
        // Keep the legacy response contract available to existing consumers, but the actionable
        // Overview explicitly omits analytics it no longer renders.
        if (request.IncludeLegacyAnalytics)
        {
            var enrollmentGroups = context.Enrollments.AsNoTracking()
                .Where(e => e.Status == EnrollmentStatus.Active && operationalClasses.Select(c => c.Id).Contains(e.ClassId))
                .GroupBy(e => new { e.Class.Course.ProgramId, e.Class.Course.Program.Name });
            var enrollmentByProgram = await enrollmentGroups
                .Select(group => new { group.Key.ProgramId, group.Key.Name, Seats = group.Count() })
                .OrderByDescending(group => group.Seats).ThenBy(group => group.ProgramId)
                .Take(3).ToListAsync(cancellationToken);
            enrollmentMix = enrollmentByProgram.Select(group => new ProgramEnrollmentDto(group.Name, group.Seats)).ToList();
            var otherSeats = enrollmentSeats - enrollmentMix.Sum(group => group.Seats);
            if (otherSeats > 0) enrollmentMix.Add(new ProgramEnrollmentDto("Other programs", otherSeats));

            pulse = await programs.Where(p => p.Status == ProgramStatus.Active)
                .OrderBy(p => p.Name).ThenBy(p => p.Id).Take(3)
                .Select(p => new ProgramPulseDto(p.Id, p.Name,
                    p.Courses.SelectMany(course => course.Classes).Count(),
                    p.Courses.SelectMany(course => course.Classes).Sum(c => c.Enrollments.Count(e => e.Status == EnrollmentStatus.Active)),
                    p.Courses.SelectMany(course => course.Classes).Sum(c => (int)c.Capacity)))
                .ToListAsync(cancellationToken);
        }
        Expression<Func<Helix.Domain.Entities.Class, ClassSetupIssueDto>> issueProjection = c =>
            new ClassSetupIssueDto(c.Id, c.Name, c.Course.Name,
                c.MentorId == null, c.ScheduleSlots == null && string.IsNullOrWhiteSpace(c.SchedulePattern)
                    && !c.Sessions.Any(s => s.Status != SessionStatus.Cancelled),
                c.StartDate == null || c.EndDate == null || c.EndDate < c.StartDate
                    || c.Course.Program.StartDate == null || c.Course.Program.EndDate == null
                    || c.StartDate < c.Course.Program.StartDate || c.EndDate > c.Course.Program.EndDate,
                c.Course.Program.Name, c.Course.Program.Status,
                c.Status, c.Status == ClassStatus.InProgress || c.Status == ClassStatus.Completed
                    || c.Sessions.Any(s => s.Status == SessionStatus.Done
                        || (s.Status != SessionStatus.Cancelled
                            && (s.SessionDate < today || (s.SessionDate == today && s.StartTime <= time))))
                    || c.Sessions.Any(s => s.AttendanceRecords.Any()),
                c.MentorId != null && (c.Mentor == null || c.Mentor.Role != UserRole.Mentor || c.Mentor.Status != UserStatus.Active),
                c.StartDate != null && c.EndDate != null && (c.EndDate < c.StartDate
                    || c.Course.Program.StartDate == null || c.Course.Program.EndDate == null
                    || c.StartDate < c.Course.Program.StartDate || c.EndDate > c.Course.Program.EndDate));
        var attention = await ClassSetupIssues.Filter(attentionClasses, request.SetupIssue)
            .OrderBy(c => c.Status == ClassStatus.InProgress ? 0 : 1)
            .ThenBy(c => c.Name).ThenBy(c => c.Id).Take(5)
            .Select(issueProjection)
            .ToListAsync(cancellationToken);
        var preparation = await preparationClasses.OrderBy(c => c.Name).ThenBy(c => c.Id).Take(3)
            .Select(issueProjection)
            .ToListAsync(cancellationToken);

        return new CoordinatorOverviewDto(asOf, weekStart, weekEnd, activePrograms, draftPrograms,
            classCount, assignedClasses, issueCount, weeklyActivity.Sum(day => day.Sessions),
            weeklyActivity.Single(day => day.Date == today).Sessions, enrollmentSeats,
            weeklyActivity, enrollmentMix, pulse, attention, preparationCount, preparation, attentionCounts, programCounts?.Total ?? 0);
    }
}
