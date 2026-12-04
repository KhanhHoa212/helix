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
        // Execute each heavy evidence query once grouped by (ClassId, Date); derive weekly trends,
        // overall totals, active class ids and per-class breakdowns in memory.
        var attendanceCells = await attendance.GroupBy(r => new { r.ClassId, r.Date }).Select(g => new
        {
            g.Key.ClassId, g.Key.Date,
            Present = g.Count(r => r.Status == AttendanceStatus.Present), Late = g.Count(r => r.Status == AttendanceStatus.Late),
            Absent = g.Count(r => r.Status == AttendanceStatus.Absent), Excused = g.Count(r => r.Status == AttendanceStatus.Excused),
            Unrecorded = g.Count(r => r.Status == null)
        }).ToListAsync(ct);
        var assignmentCells = await assignments.GroupBy(r => new { r.ClassId, r.Date }).Select(g => new
        {
            g.Key.ClassId, g.Key.Date,
            Missing = g.Count(r => r.Missing), AwaitingGrade = g.Count(r => r.AwaitingGrade),
            Unreleased = g.Count(r => r.Unreleased), Returned = g.Count(r => r.Returned)
        }).ToListAsync(ct);

        var trend = Enumerable.Range(0, request.Weeks).Select(i =>
        {
            var week = from.AddDays(7 * i);
            var weekEnd = week.AddDays(7);
            var a = attendanceCells.Where(d => d.Date >= week && d.Date < weekEnd).ToList();
            var work = assignmentCells.Where(d => d.Date >= week && d.Date < weekEnd).ToList();
            return new LearningWeekDto(week,
                new(a.Sum(d => d.Present), a.Sum(d => d.Late), a.Sum(d => d.Absent), a.Sum(d => d.Excused), a.Sum(d => d.Unrecorded)),
                new(work.Sum(d => d.Missing), work.Sum(d => d.AwaitingGrade), work.Sum(d => d.Unreleased), work.Sum(d => d.Returned)));
        }).ToList();

        var attendanceByClass = attendanceCells.GroupBy(c => c.ClassId).ToDictionary(
            g => g.Key,
            g => new AttendanceCountsDto(g.Sum(d => d.Present), g.Sum(d => d.Late), g.Sum(d => d.Absent), g.Sum(d => d.Excused), g.Sum(d => d.Unrecorded)));
        var workByClass = assignmentCells.GroupBy(c => c.ClassId).ToDictionary(
            g => g.Key,
            g => new AssignmentCountsDto(g.Sum(d => d.Missing), g.Sum(d => d.AwaitingGrade), g.Sum(d => d.Unreleased), g.Sum(d => d.Returned)));
        var activeClassIds = attendanceByClass.Keys.Union(workByClass.Keys).ToList();
        var totalClasses = activeClassIds.Count;
        var pageClasses = totalClasses == 0 ? [] : await MonitoringQueries.LearningClasses(db, request, view)
            .Where(c => activeClassIds.Contains(c.Id))
            .OrderBy(c => c.Name).ThenBy(c => c.Id)
            .Skip((request.PageNumber - 1) * request.PageSize).Take(request.PageSize)
            .Select(c => new { c.Id, c.Name, Course = c.Course.Name, Program = c.Course.Program.Name })
            .ToListAsync(ct);
        var zeroAttendance = new AttendanceCountsDto(0, 0, 0, 0, 0);
        var zeroWork = new AssignmentCountsDto(0, 0, 0, 0);
        var rows = pageClasses.Select(c => new ClassLearningDto(
            c.Id, c.Name, c.Course, c.Program,
            attendanceByClass.GetValueOrDefault(c.Id) ?? zeroAttendance,
            workByClass.GetValueOrDefault(c.Id) ?? zeroWork)).ToList();

        var ids = MonitoringQueries.LearningClasses(db, request, view).Select(c => c.Id);
        // Queue follows grading-handler eligibility: deadline reached and no newer attempt (even a withdrawn attempt).
        var queue = db.Submissions.AsNoTracking().Where(s => ids.Contains(s.Assignment.ClassId)
            && s.Assignment.Status != AssignmentStatus.Draft && s.Assignment.Deadline <= now
            && s.SubmittedAt != null && s.Status != SubmissionStatus.NotSubmitted
            && !db.Submissions.Any(other => other.AssignmentId == s.AssignmentId && other.StudentId == s.StudentId
                && other.AttemptNumber > s.AttemptNumber));
        if (students is not null) queue = queue.Where(s => students.Contains(s.StudentId));

        int awaiting;
        int unreleased;
        List<MentorGradingQueueDto> mentorQueue;
        if (view.HopeSchoolOnly)
        {
            // Hope School sees how much work waits, not which staff member holds it.
            var totals = await queue
                .Select(s => new
                {
                    HasCurrentGrade = s.Grades.Any(g => g.IsCurrent),
                    IsReturned = s.Status == SubmissionStatus.Returned,
                })
                .Where(x => !x.HasCurrentGrade || !x.IsReturned)
                .GroupBy(_ => 1)
                .Select(g => new
                {
                    AwaitingGrade = g.Count(x => !x.HasCurrentGrade),
                    Unreleased = g.Count(x => x.HasCurrentGrade),
                })
                .FirstOrDefaultAsync(ct);
            awaiting = totals?.AwaitingGrade ?? 0;
            unreleased = totals?.Unreleased ?? 0;
            mentorQueue = [];
        }
        else
        {
            // One grouped query yields overall awaiting/unreleased totals plus the top-five mentor queue.
            var byMentor = await queue
                .Select(s => new
                {
                    s.Assignment.Class.MentorId,
                    Name = s.Assignment.Class.Mentor == null ? "Unassigned class" : s.Assignment.Class.Mentor!.FullName,
                    HasCurrentGrade = s.Grades.Any(g => g.IsCurrent),
                    IsReturned = s.Status == SubmissionStatus.Returned,
                })
                .Where(x => !x.HasCurrentGrade || !x.IsReturned)
                .GroupBy(x => new { x.MentorId, x.Name })
                .Select(g => new
                {
                    g.Key.MentorId,
                    g.Key.Name,
                    AwaitingGrade = g.Count(x => !x.HasCurrentGrade),
                    Unreleased = g.Count(x => x.HasCurrentGrade),
                })
                .ToListAsync(ct);
            awaiting = byMentor.Sum(m => m.AwaitingGrade);
            unreleased = byMentor.Sum(m => m.Unreleased);
            mentorQueue = byMentor
                .OrderByDescending(m => m.AwaitingGrade + m.Unreleased).ThenBy(m => m.MentorId)
                .Take(5)
                .Select(m => new MentorGradingQueueDto(m.MentorId, m.Name, m.AwaitingGrade, m.Unreleased))
                .ToList();
        }

        return new(clock.UtcNow, from, today,
            new(attendanceCells.Sum(d => d.Present), attendanceCells.Sum(d => d.Late), attendanceCells.Sum(d => d.Absent),
                attendanceCells.Sum(d => d.Excused), attendanceCells.Sum(d => d.Unrecorded)),
            new(assignmentCells.Sum(d => d.Missing), assignmentCells.Sum(d => d.AwaitingGrade),
                assignmentCells.Sum(d => d.Unreleased), assignmentCells.Sum(d => d.Returned)),
            trend, new() { Items = rows, PageNumber = request.PageNumber, PageSize = request.PageSize, TotalCount = totalClasses },
            awaiting, unreleased, mentorQueue, LearningMonitoringQueries.EligibilityNote);
    }
}
