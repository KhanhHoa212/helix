using Helix.Application.Common.Responses;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Sessions;
using Helix.Application.Features.Classes.DTOs;
using Helix.Application.Features.Classes.Common;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Classes.Queries.GetClasses;

public class GetClassesQueryHandler : IRequestHandler<GetClassesQuery, PagedResponse<ClassDto>>
{
    private readonly IApplicationDbContext _context;
    private readonly IDateTimeService _clock;
    private readonly ICurrentUserService _currentUser;

    public GetClassesQueryHandler(IApplicationDbContext context, IDateTimeService clock, ICurrentUserService currentUser)
    {
        _context = context;
        _clock = clock;
        _currentUser = currentUser;
    }

    public async Task<PagedResponse<ClassDto>> Handle(GetClassesQuery request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);
        var localNow = SessionJoinWindow.LocalNow(_clock.UtcNow);
        var today = DateOnly.FromDateTime(localNow);
        var time = TimeOnly.FromDateTime(localNow);
        var query = ClassReadScope.Apply(_context.Classes.AsNoTracking(), actor);

        if (request.CourseId.HasValue)
        {
            query = query.Where(c => c.CourseId == request.CourseId.Value);
        }

        if (request.SetupIssue.HasValue)
            query = ClassSetupIssues.Filter(ClassSetupIssues.Operational(query), request.SetupIssue.Value);

        if (request.ProgramId.HasValue)
        {
            query = query.Where(c => c.Course.ProgramId == request.ProgramId.Value);
        }

        if (request.MentorId.HasValue)
        {
            query = query.Where(c => c.MentorId == request.MentorId.Value);
        }

        if (request.Status.HasValue)
        {
            query = query.Where(c => c.Status == request.Status.Value);
        }

        if (!string.IsNullOrWhiteSpace(request.SearchTerm))
        {
            var search = request.SearchTerm.Trim().ToLower();
            query = query.Where(c => c.Name.ToLower().Contains(search) ||
                                     c.Course.Name.ToLower().Contains(search) ||
                                     c.Course.Program.Name.ToLower().Contains(search) ||
                                     (c.Mentor != null && c.Mentor.FullName.ToLower().Contains(search)));
        }

        var totalCount = await query.CountAsync(cancellationToken);

        var pageNumber = request.PageNumber > 0 ? request.PageNumber : 1;
        var pageSize = request.PageSize > 0 ? request.PageSize : 20;

        // Reuse the action-center predicates; the directory must not invent a second
        // readiness rule or flag draft/historical parents. Composed into the page query.
        var operational = ClassSetupIssues.Operational(_context.Classes.AsNoTracking());
        var mentorIssues = ClassSetupIssues.Filter(operational, ClassSetupIssueFilter.Mentor).Select(c => c.Id);
        var periodIssues = ClassSetupIssues.Filter(operational, ClassSetupIssueFilter.Period).Select(c => c.Id);
        var scheduleIssues = ClassSetupIssues.Filter(operational, ClassSetupIssueFilter.Schedule).Select(c => c.Id);

        // Match the Overview action queue while retaining directory ordering outside setup scope.
        var orderedQuery = request.SetupIssue.HasValue
            ? query.OrderBy(c => c.Status == ClassStatus.InProgress ? 0 : 1).ThenBy(c => c.Name).ThenBy(c => c.Id)
            : query.OrderByDescending(c => c.CreatedAt).ThenByDescending(c => c.Id);
        var rawItems = await orderedQuery
            .Skip((pageNumber - 1) * pageSize)
            .Take(pageSize)
            .Select(c => new
            {
                c.Id,
                c.CourseId,
                CourseName = c.Course.Name,
                c.Course.ProgramId,
                ProgramName = c.Course.Program.Name,
                c.Name,
                c.Capacity,
                c.Status,
                MentorNeedsReview = mentorIssues.Contains(c.Id),
                PeriodNeedsReview = periodIssues.Contains(c.Id),
                ScheduleNeedsReview = scheduleIssues.Contains(c.Id),
                c.MentorId,
                MentorName = c.Mentor != null ? c.Mentor.FullName : null,
                c.StartDate,
                c.EndDate,
                c.SchedulePattern,
                c.ScheduleSlots,
                ActiveEnrollmentsCount = c.Enrollments.Count(e => e.Status == EnrollmentStatus.Active),
                SessionsCount = actor.Role == UserRole.Mentor || actor.Role == UserRole.Student
                    ? c.Sessions.Count(s => s.Status != SessionStatus.Cancelled)
                    : c.Sessions.Count,
                UpcomingSessionsCount = c.Sessions.Count(s => s.Status == SessionStatus.Upcoming),
                NextSessionDate = c.Sessions
                    .Where(s => s.Status == SessionStatus.Upcoming
                        && (s.SessionDate > today || (s.SessionDate == today && s.StartTime >= time)))
                    .OrderBy(s => s.SessionDate)
                    .ThenBy(s => s.StartTime)
                    .Select(s => (DateOnly?)s.SessionDate)
                    .FirstOrDefault(),
                NextSessionStartTime = c.Sessions
                    .Where(s => s.Status == SessionStatus.Upcoming
                        && (s.SessionDate > today || (s.SessionDate == today && s.StartTime >= time)))
                    .OrderBy(s => s.SessionDate)
                    .ThenBy(s => s.StartTime)
                    .Select(s => (TimeOnly?)s.StartTime)
                    .FirstOrDefault(),
                c.CreatedAt,
                c.UpdatedAt
            })
            .ToListAsync(cancellationToken);

        var items = rawItems.Select(c => new ClassDto(
            c.Id,
            c.CourseId,
            c.CourseName,
            c.ProgramId,
            c.ProgramName,
            c.Name,
            c.Capacity,
            c.Status,
            c.MentorId,
            c.MentorName,
            c.StartDate,
            c.EndDate,
            c.SchedulePattern,
            c.ActiveEnrollmentsCount,
            c.SessionsCount,
            c.CreatedAt,
            c.UpdatedAt,
            c.ScheduleSlots?.Select(s => new ClassScheduleSlotDto(s.DayOfWeek, s.StartTime, s.EndTime)).ToList(),
            c.UpcomingSessionsCount,
            c.NextSessionDate,
            c.NextSessionStartTime,
            AcademicPeriodPolicy.Progress(c.StartDate, c.EndDate, _clock.UtcNow),
            new[]
            {
                (Issue: ClassSetupIssueFilter.Mentor, Missing: c.MentorNeedsReview),
                (Issue: ClassSetupIssueFilter.Period, Missing: c.PeriodNeedsReview),
                (Issue: ClassSetupIssueFilter.Schedule, Missing: c.ScheduleNeedsReview)
            }.Where(issue => issue.Missing).Select(issue => issue.Issue).ToArray()
        )).ToList();

        return new PagedResponse<ClassDto>
        {
            Items = items,
            PageNumber = pageNumber,
            PageSize = pageSize,
            TotalCount = totalCount
        };
    }
}
