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

        var programCounts = await programs.GroupBy(p => 1).Select(group => new
        {
            Total = group.Count(),
            Active = group.Count(p => p.Status == ProgramStatus.Active),
            Draft = group.Count(p => p.Status == ProgramStatus.Draft)
        }).SingleOrDefaultAsync(cancellationToken);
        var activePrograms = programCounts?.Active ?? 0;
        var draftPrograms = programCounts?.Draft ?? 0;

        // Fetch all active/upcoming class setup & enrollment metrics in a single SQL query instead of 10 sequential roundtrips.
        var classRows = await currentClasses
            .Select(c => new
            {
                c.Id,
                c.Name,
                c.Status,
                CourseName = c.Course.Name,
                ProgramName = c.Course.Program.Name,
                ProgramStatus = c.Course.Program.Status,
                ProgramStartDate = c.Course.Program.StartDate,
                ProgramEndDate = c.Course.Program.EndDate,
                c.StartDate,
                c.EndDate,
                c.MentorId,
                HasActiveMentor = c.Mentor != null
                    && c.Mentor.Role == UserRole.Mentor
                    && c.Mentor.Status == UserStatus.Active,
                HasScheduleSlots = c.ScheduleSlots != null,
                c.SchedulePattern,
                HasNonCancelledSession = c.Sessions.Any(s => s.Status != SessionStatus.Cancelled),
                HasDeliveryStarted = c.Status == ClassStatus.InProgress || c.Status == ClassStatus.Completed
                    || c.Sessions.Any(s => s.Status == SessionStatus.Done
                        || (s.Status != SessionStatus.Cancelled
                            && (s.SessionDate < today || (s.SessionDate == today && s.StartTime <= time))))
                    || c.Sessions.Any(s => s.AttendanceRecords.Any()),
                ActiveEnrollmentCount = c.Enrollments.Count(e => e.Status == EnrollmentStatus.Active)
            })
            .ToListAsync(cancellationToken);

        var evaluated = classRows.Select(c =>
        {
            var missingMentor = c.MentorId == null;
            var invalidMentor = c.MentorId != null && !c.HasActiveMentor;
            var hasMentorIssue = missingMentor || invalidMentor;
            var missingSchedule = !c.HasScheduleSlots
                && string.IsNullOrWhiteSpace(c.SchedulePattern)
                && !c.HasNonCancelledSession;
            var invalidPeriod = c.StartDate != null && c.EndDate != null
                && (c.EndDate < c.StartDate
                    || c.ProgramStartDate == null || c.ProgramEndDate == null
                    || c.StartDate < c.ProgramStartDate || c.EndDate > c.ProgramEndDate);
            var missingPeriod = c.StartDate == null || c.EndDate == null || invalidPeriod;
            var hasAnyIssue = hasMentorIssue || missingSchedule || missingPeriod;
            return new
            {
                Row = c,
                IsOperational = c.ProgramStatus == ProgramStatus.Active,
                HasMentorIssue = hasMentorIssue,
                MissingSchedule = missingSchedule,
                MissingPeriod = missingPeriod,
                HasAnyIssue = hasAnyIssue,
                Dto = new ClassSetupIssueDto(
                    c.Id, c.Name, c.CourseName,
                    missingMentor, missingSchedule, missingPeriod,
                    c.ProgramName, c.ProgramStatus,
                    c.Status, c.HasDeliveryStarted,
                    invalidMentor, invalidPeriod)
            };
        }).ToList();

        var operational = evaluated.Where(x => x.IsOperational).ToList();
        var classCount = operational.Count;
        var assignedClasses = operational.Count(x => x.Row.HasActiveMentor);
        var issueCount = evaluated.Count(x => x.HasAnyIssue);
        var preparationRows = evaluated
            .Where(x => x.HasAnyIssue && x.Row.ProgramStatus == ProgramStatus.Draft)
            .ToList();
        var preparationCount = preparationRows.Count;
        var attentionRows = operational.Where(x => x.HasAnyIssue).ToList();
        var attentionCounts = new ClassSetupIssueCountsDto(
            issueCount - preparationCount,
            attentionRows.Count(x => x.HasMentorIssue),
            attentionRows.Count(x => x.MissingSchedule),
            attentionRows.Count(x => x.MissingPeriod));

        var operationalClassIds = operational.Select(x => x.Row.Id).ToList();
        var dailyCounts = operationalClassIds.Count == 0
            ? []
            : await context.Sessions.AsNoTracking()
                .Where(s => s.Status != SessionStatus.Cancelled
                    && operationalClassIds.Contains(s.ClassId)
                    && s.SessionDate >= weekStart && s.SessionDate <= weekEnd)
                .GroupBy(s => s.SessionDate)
                .Select(group => new DailySessionCountDto(group.Key, group.Count()))
                .ToListAsync(cancellationToken);
        var weeklyActivity = Enumerable.Range(0, 7).Select(offset =>
        {
            var date = weekStart.AddDays(offset);
            return new DailySessionCountDto(date, dailyCounts.FirstOrDefault(day => day.Date == date)?.Sessions ?? 0);
        }).ToList();

        var enrollmentSeats = operational.Sum(x => x.Row.ActiveEnrollmentCount);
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

        var filteredAttention = request.SetupIssue switch
        {
            ClassSetupIssueFilter.Mentor => attentionRows.Where(x => x.HasMentorIssue),
            ClassSetupIssueFilter.Schedule => attentionRows.Where(x => x.MissingSchedule),
            ClassSetupIssueFilter.Period => attentionRows.Where(x => x.MissingPeriod),
            _ => attentionRows
        };
        var attention = filteredAttention
            .OrderBy(x => x.Row.Status == ClassStatus.InProgress ? 0 : 1)
            .ThenBy(x => x.Row.Name, StringComparer.Ordinal)
            .ThenBy(x => x.Row.Id)
            .Take(5)
            .Select(x => x.Dto)
            .ToList();
        var preparation = preparationRows
            .OrderBy(x => x.Row.Name, StringComparer.Ordinal)
            .ThenBy(x => x.Row.Id)
            .Take(3)
            .Select(x => x.Dto)
            .ToList();

        return new CoordinatorOverviewDto(asOf, weekStart, weekEnd, activePrograms, draftPrograms,
            classCount, assignedClasses, issueCount, weeklyActivity.Sum(day => day.Sessions),
            weeklyActivity.Single(day => day.Date == today).Sessions, enrollmentSeats,
            weeklyActivity, enrollmentMix, pulse, attention, preparationCount, preparation, attentionCounts, programCounts?.Total ?? 0);
    }
}
