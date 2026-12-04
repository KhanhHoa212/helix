using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Responses;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Dashboard.DTOs;
using Helix.Application.Features.Sessions;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Dashboard.Queries.GetCoordinatorLearning;

public class GetCoordinatorLearningQueryHandler(IApplicationDbContext db, ICurrentUserService currentUser, IDateTimeService clock)
    : IRequestHandler<GetCoordinatorLearningQuery, CoordinatorLearningDto>
{
    public async Task<CoordinatorLearningDto> Handle(GetCoordinatorLearningQuery request, CancellationToken ct)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(db, currentUser, ct);
        var view = MonitoringQueries.LearningReader(actor);
        var scopeClassIds = MonitoringQueries.LearningClasses(db, request, view).Select(c => c.Id);
        var students = MonitoringQueries.LearningStudents(db, view);
        var localNow = SessionJoinWindow.LocalNow(clock.UtcNow);
        var today = DateOnly.FromDateTime(localNow);
        var monday = today.AddDays(-(((int)today.DayOfWeek + 6) % 7));
        var from = monday.AddDays(-7 * (request.Weeks - 1));
        var fromUtc = new DateTimeOffset(from.ToDateTime(TimeOnly.MinValue), TimeSpan.FromHours(7)).ToUniversalTime();
        var now = new DateTimeOffset(DateTime.SpecifyKind(clock.UtcNow, DateTimeKind.Utc));
        var attendance = LearningMonitoringQueries.Attendance(db, scopeClassIds, from, today, TimeOnly.FromDateTime(localNow));
        var assignments = LearningMonitoringQueries.Assignments(db, scopeClassIds, fromUtc, now);
        if (students is not null)
        {
            attendance = attendance.Where(r => students.Contains(r.StudentId));
            assignments = assignments.Where(r => students.Contains(r.StudentId));
        }
        var days = await attendance.GroupBy(r => r.Date).Select(g => new
        {
            Date = g.Key, Present = g.Count(r => r.Status == AttendanceStatus.Present), Late = g.Count(r => r.Status == AttendanceStatus.Late),
            Absent = g.Count(r => r.Status == AttendanceStatus.Absent), Excused = g.Count(r => r.Status == AttendanceStatus.Excused), Unrecorded = g.Count(r => r.Status == null)
        }).ToListAsync(ct);
        var dueDays = await assignments.GroupBy(r => r.Date).Select(g => new
        {
            Date = g.Key, Missing = g.Count(r => r.Missing), AwaitingGrade = g.Count(r => r.AwaitingGrade), Unreleased = g.Count(r => r.Unreleased), Returned = g.Count(r => r.Returned)
        }).ToListAsync(ct);
        var trend = Enumerable.Range(0, request.Weeks).Select(i =>
        {
            var week = from.AddDays(7 * i);
            var a = days.Where(d => d.Date >= week && d.Date < week.AddDays(7)).ToList();
            var work = dueDays.Where(d => d.Date >= week && d.Date < week.AddDays(7)).ToList();
            return new LearningWeekDto(week, new(a.Sum(d => d.Present), a.Sum(d => d.Late), a.Sum(d => d.Absent), a.Sum(d => d.Excused), a.Sum(d => d.Unrecorded)),
                new(work.Sum(d => d.Missing), work.Sum(d => d.AwaitingGrade), work.Sum(d => d.Unreleased), work.Sum(d => d.Returned)));
        }).ToList();
        var classAttendance = attendance.GroupBy(r => r.ClassId).Select(g => new
        {
            Id = g.Key, Present = g.Count(r => r.Status == AttendanceStatus.Present), Late = g.Count(r => r.Status == AttendanceStatus.Late),
            Absent = g.Count(r => r.Status == AttendanceStatus.Absent), Excused = g.Count(r => r.Status == AttendanceStatus.Excused), Unrecorded = g.Count(r => r.Status == null)
        });
        var classAssignments = assignments.GroupBy(r => r.ClassId).Select(g => new
        {
            Id = g.Key, Missing = g.Count(r => r.Missing), AwaitingGrade = g.Count(r => r.AwaitingGrade), Unreleased = g.Count(r => r.Unreleased), Returned = g.Count(r => r.Returned)
        });
        var classes = MonitoringQueries.LearningClasses(db, request, view).Where(c => attendance.Any(r => r.ClassId == c.Id) || assignments.Any(r => r.ClassId == c.Id));
        var totalClasses = await classes.CountAsync(ct);
        var page = classes.OrderBy(c => c.Name).ThenBy(c => c.Id).Skip((request.PageNumber - 1) * request.PageSize).Take(request.PageSize);
        // The page and its per-class counts are read separately and joined in memory: a left join onto
        // grouped subqueries makes the provider read NULL into non-nullable counts for classes without rows.
        var pageClasses = await page.Select(c => new { c.Id, c.Name, Course = c.Course.Name, Program = c.Course.Program.Name }).ToListAsync(ct);
        var pageIds = pageClasses.Select(c => c.Id).ToList();
        var attendanceByClass = await classAttendance.Where(a => pageIds.Contains(a.Id)).ToDictionaryAsync(a => a.Id, ct);
        var workByClass = await classAssignments.Where(w => pageIds.Contains(w.Id)).ToDictionaryAsync(w => w.Id, ct);
        var rows = pageClasses.Select(c =>
        {
            var a = attendanceByClass.GetValueOrDefault(c.Id);
            var w = workByClass.GetValueOrDefault(c.Id);
            return new ClassLearningDto(c.Id, c.Name, c.Course, c.Program,
                new(a?.Present ?? 0, a?.Late ?? 0, a?.Absent ?? 0, a?.Excused ?? 0, a?.Unrecorded ?? 0),
                new(w?.Missing ?? 0, w?.AwaitingGrade ?? 0, w?.Unreleased ?? 0, w?.Returned ?? 0));
        }).ToList();
        var ids = MonitoringQueries.LearningClasses(db, request, view).Select(c => c.Id);
        // Queue follows grading-handler eligibility: deadline reached and no newer attempt (even a withdrawn attempt).
        var queue = db.Submissions.AsNoTracking().Where(s => ids.Contains(s.Assignment.ClassId)
            && s.Assignment.Status != AssignmentStatus.Draft && s.Assignment.Deadline <= now
            && s.SubmittedAt != null && s.Status != SubmissionStatus.NotSubmitted
            && !db.Submissions.Any(other => other.AssignmentId == s.AssignmentId && other.StudentId == s.StudentId
                && other.AttemptNumber > s.AttemptNumber));
        if (students is not null) queue = queue.Where(s => students.Contains(s.StudentId));
        var awaiting = await queue.CountAsync(s => !s.Grades.Any(g => g.IsCurrent), ct);
        var unreleased = await queue.CountAsync(s => s.Status != SubmissionStatus.Returned && s.Grades.Any(g => g.IsCurrent), ct);
        // Hope School sees how much work waits, not which staff member holds it.
        var mentorQueue = view.HopeSchoolOnly ? [] : await (from s in queue
                                 join g in db.Grades.AsNoTracking().Where(g => g.IsCurrent) on s.Id equals g.SubmissionId into grades
                                 from g in grades.DefaultIfEmpty()
                                 where g == null || s.Status != SubmissionStatus.Returned
                                 group new { s, g } by new { s.Assignment.Class.MentorId, Name = s.Assignment.Class.Mentor == null ? "Unassigned class" : s.Assignment.Class.Mentor!.FullName } into groupRows
                                 select new { groupRows.Key.MentorId, groupRows.Key.Name,
                                     AwaitingGrade = groupRows.Count(r => r.g == null), Unreleased = groupRows.Count(r => r.g != null) })
            .OrderByDescending(m => m.AwaitingGrade + m.Unreleased).ThenBy(m => m.MentorId).Take(5)
            .Select(m => new MentorGradingQueueDto(m.MentorId, m.Name, m.AwaitingGrade, m.Unreleased)).ToListAsync(ct);
        return new(clock.UtcNow, from, today,
            new(days.Sum(d => d.Present), days.Sum(d => d.Late), days.Sum(d => d.Absent), days.Sum(d => d.Excused), days.Sum(d => d.Unrecorded)),
            new(dueDays.Sum(d => d.Missing), dueDays.Sum(d => d.AwaitingGrade), dueDays.Sum(d => d.Unreleased), dueDays.Sum(d => d.Returned)),
            trend, new() { Items = rows, PageNumber = request.PageNumber, PageSize = request.PageSize, TotalCount = totalClasses },
            awaiting, unreleased, mentorQueue, LearningMonitoringQueries.EligibilityNote);
    }
}
