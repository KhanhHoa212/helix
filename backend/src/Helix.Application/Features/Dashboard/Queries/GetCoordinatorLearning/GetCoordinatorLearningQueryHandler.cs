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
        request = request with { AudienceStudents = await MonitoringQueries.AuthorizeAsync(db, currentUser, request, ct) };
        await MonitoringQueries.ValidateHierarchyAsync(db, request, ct);
        var period = MonitoringPeriod.Resolve(request, clock.UtcNow);
        var from = period.From; var today = period.To; var now = period.UntilUtc;
        var attendance = LearningMonitoringQueries.Attendance(db, request, from, today, period.EndLocalTime);
        var assignments = LearningMonitoringQueries.Assignments(db, request, period.FromUtc, now);
        var baseAttendance = attendance; var baseAssignments = assignments;
        var scopedIds = MonitoringQueries.Classes(db, request).Select(c => c.Id);
        if (request.Problem == "Unrecorded") scopedIds = scopedIds.Where(id => baseAttendance.Any(r => r.ClassId == id && r.Status == null));
        if (request.Problem == "Absent") scopedIds = scopedIds.Where(id => baseAttendance.Any(r => r.ClassId == id && r.Status == AttendanceStatus.Absent));
        if (request.Problem == "MissingWork") scopedIds = scopedIds.Where(id => baseAssignments.Any(r => r.ClassId == id && r.Missing));
        attendance = attendance.Where(r => scopedIds.Contains(r.ClassId));
        assignments = assignments.Where(r => scopedIds.Contains(r.ClassId));
        var classAttendance = attendance.GroupBy(r => r.ClassId).Select(g => new
        {
            Id = g.Key,
            Present = g.Count(r => r.Status == AttendanceStatus.Present),
            Late = g.Count(r => r.Status == AttendanceStatus.Late),
            Absent = g.Count(r => r.Status == AttendanceStatus.Absent),
            Excused = g.Count(r => r.Status == AttendanceStatus.Excused),
            Unrecorded = g.Count(r => r.Status == null),
            Unattributed = g.Count(r => r.HasUnattributedRecord), Legacy = g.Count(r => r.HasLegacyRecord), Review = g.Count(r => r.NeedsReview)
        });
        var classAssignments = assignments.GroupBy(r => r.ClassId).Select(g => new
        {
            Id = g.Key,
            Missing = g.Count(r => r.Missing),
            AwaitingGrade = g.Count(r => r.AwaitingGrade),
            Unreleased = g.Count(r => r.Unreleased),
            Returned = g.Count(r => r.Returned)
        });
        var classes = MonitoringQueries.Classes(db, request).Where(c => scopedIds.Contains(c.Id));
        if (!request.Overview) classes = classes.Where(c => attendance.Any(r => r.ClassId == c.Id) || assignments.Any(r => r.ClassId == c.Id));
        if (!string.IsNullOrWhiteSpace(request.Search))
        {
            var term = request.Search.Trim().ToLower();
            classes = classes.Where(c => c.Name.ToLower().Contains(term) || c.Course.Name.ToLower().Contains(term) || c.Course.Program.Name.ToLower().Contains(term));
        }
        var flagged = MonitoringDashboardQueries.AttentionPairs(db, request with { Search = null }, period);
        var enrollmentSeats = db.Enrollments.AsNoTracking().Where(e => e.Status == EnrollmentStatus.Active);
        if (request.AudienceStudents != null) { var allowed = request.AudienceStudents; enrollmentSeats = enrollmentSeats.Where(e => allowed.Contains(e.StudentId)); }
        var classMetrics = classes.Select(c => new {
            Class = c,
            Seats = enrollmentSeats.Count(e => e.ClassId == c.Id),
            Attention = flagged.Count(p => p.ClassId == c.Id),
            Mean = assignments.Where(w => w.ClassId == c.Id && w.ReturnedScorePercent != null).Average(w => w.ReturnedScorePercent)
        });
        var totalClasses = await classes.CountAsync(ct);
        var sorted = request.Sort switch {
            "priority" => classMetrics.OrderByDescending(c => c.Attention).ThenBy(c => c.Class.Name).ThenBy(c => c.Class.Id),
            "score" => classMetrics.OrderBy(c => c.Mean == null).ThenBy(c => c.Mean).ThenBy(c => c.Class.Name).ThenBy(c => c.Class.Id),
            _ => classMetrics.OrderBy(c => c.Class.Name).ThenBy(c => c.Class.Id)
        };
        var page = sorted.Skip((request.PageNumber - 1) * request.PageSize).Take(request.PageSize);
        // Keep entity joins and aggregate columns nullable across LEFT JOINs.
        // Project nullable aggregate columns before constructing DTOs. A LEFT JOIN may
        // have no attendance or assignment group for a class with only one kind of evidence.
        var classRows = await (from metric in page
                          let c = metric.Class
                          join a in classAttendance on c.Id equals a.Id into ag
                          from a in ag.DefaultIfEmpty()
                          join w in classAssignments on c.Id equals w.Id into wg
                          from w in wg.DefaultIfEmpty()
                          select new { metric.Seats, metric.Attention, c.Capacity, c.Id, c.Name, CourseName = c.Course.Name, ProgramName = c.Course.Program.Name,
                              MentorName = c.Mentor == null ? null : c.Mentor!.FullName,
                              APresent = a == null ? null : (int?)a.Present,
                              ALate = a == null ? null : (int?)a.Late,
                              AAbsent = a == null ? null : (int?)a.Absent,
                              AExcused = a == null ? null : (int?)a.Excused,
                              AUnrecorded = a == null ? null : (int?)a.Unrecorded,
                              AUnattributed = a == null ? null : (int?)a.Unattributed,
                              ALegacy = a == null ? null : (int?)a.Legacy,
                              AReview = a == null ? null : (int?)a.Review,
                              WMissing = w == null ? null : (int?)w.Missing,
                              WAwaitingGrade = w == null ? null : (int?)w.AwaitingGrade,
                              WUnreleased = w == null ? null : (int?)w.Unreleased,
                              WReturned = w == null ? null : (int?)w.Returned
                          }).ToListAsync(ct);
        var rows = classRows.Select(r => new ClassLearningDto(r.Id, r.Name, r.CourseName, r.ProgramName,
            new(r.APresent ?? 0, r.ALate ?? 0, r.AAbsent ?? 0, r.AExcused ?? 0, r.AUnrecorded ?? 0, r.AUnattributed ?? 0, r.ALegacy ?? 0, r.AReview ?? 0), new(r.WMissing ?? 0, r.WAwaitingGrade ?? 0, r.WUnreleased ?? 0, r.WReturned ?? 0), r.MentorName) { EnrollmentSeats = r.Seats, Capacity = r.Capacity, AttentionStudents = r.Attention }).ToList();
        if (!request.IncludeSummary)
            return new(period.EvaluatedAtUtc, from, today, new(0, 0, 0, 0, 0), new(0, 0, 0, 0), [],
                new() { Items = rows, PageNumber = request.PageNumber, PageSize = request.PageSize, TotalCount = totalClasses },
                0, 0, [], LearningMonitoringQueries.EligibilityNote) { Context = period.Context(request) };
        var attention = new Dictionary<string, int>
        {
            ["All"] = await baseAttendance.Select(r => r.ClassId).Union(baseAssignments.Select(r => r.ClassId)).CountAsync(ct),
            ["Unrecorded"] = await baseAttendance.Where(r => r.Status == null).Select(r => r.ClassId).Distinct().CountAsync(ct),
            ["Absent"] = await baseAttendance.Where(r => r.Status == AttendanceStatus.Absent).Select(r => r.ClassId).Distinct().CountAsync(ct),
            ["MissingWork"] = await baseAssignments.Where(r => r.Missing).Select(r => r.ClassId).Distinct().CountAsync(ct),
            ["UnrecordedOpportunities"] = await baseAttendance.CountAsync(r => r.Status == null, ct)
        };
        var days = await attendance.GroupBy(r => r.Date).Select(g => new
        {
            Date = g.Key,
            Present = g.Count(r => r.Status == AttendanceStatus.Present),
            Late = g.Count(r => r.Status == AttendanceStatus.Late),
            Absent = g.Count(r => r.Status == AttendanceStatus.Absent),
            Excused = g.Count(r => r.Status == AttendanceStatus.Excused),
            Unrecorded = g.Count(r => r.Status == null),
            Unattributed = g.Count(r => r.HasUnattributedRecord), Legacy = g.Count(r => r.HasLegacyRecord), Review = g.Count(r => r.NeedsReview)
        }).ToListAsync(ct);
        var dueDays = await assignments.GroupBy(r => r.Date).Select(g => new
        {
            Date = g.Key,
            Missing = g.Count(r => r.Missing),
            AwaitingGrade = g.Count(r => r.AwaitingGrade),
            Unreleased = g.Count(r => r.Unreleased),
            Returned = g.Count(r => r.Returned)
        }).ToListAsync(ct);
        var trend = Enumerable.Range(0, period.WeekCount).Select(i =>
        {
            var week = period.FirstMonday.AddDays(7 * i);
            var a = days.Where(d => d.Date >= week && d.Date < week.AddDays(7)).ToList();
            var work = dueDays.Where(d => d.Date >= week && d.Date < week.AddDays(7)).ToList();
            return new LearningWeekDto(week, new(a.Sum(d => d.Present), a.Sum(d => d.Late), a.Sum(d => d.Absent), a.Sum(d => d.Excused), a.Sum(d => d.Unrecorded), a.Sum(d => d.Unattributed), a.Sum(d => d.Legacy), a.Sum(d => d.Review)),
                new(work.Sum(d => d.Missing), work.Sum(d => d.AwaitingGrade), work.Sum(d => d.Unreleased), work.Sum(d => d.Returned)));
        }).ToList();
        var queue = LearningMonitoringQueries.CurrentGradingQueue(db, request, period.EvaluatedAtUtc);
        var awaiting = await queue.CountAsync(s => !s.Grades.Any(g => g.IsCurrent), ct);
        var unreleased = await queue.CountAsync(s => s.Status != SubmissionStatus.Returned && s.Grades.Any(g => g.IsCurrent), ct);
        var mentorQueue = await (from s in queue
                                 join g in db.Grades.AsNoTracking().Where(g => g.IsCurrent) on s.Id equals g.SubmissionId into grades
                                 from g in grades.DefaultIfEmpty()
                                 where g == null || s.Status != SubmissionStatus.Returned
                                 group new { s, g } by new { s.Assignment.Class.MentorId, Name = s.Assignment.Class.Mentor == null ? "Unassigned class" : s.Assignment.Class.Mentor!.FullName } into groupRows
                                 select new
                                 {
                                     groupRows.Key.MentorId,
                                     groupRows.Key.Name,
                                     AwaitingGrade = groupRows.Count(r => r.g == null),
                                     Unreleased = groupRows.Count(r => r.g != null)
                                 })
            .OrderByDescending(m => m.AwaitingGrade + m.Unreleased).ThenBy(m => m.MentorId).Take(5)
            .Select(m => new MentorGradingQueueDto(m.MentorId, m.Name, m.AwaitingGrade, m.Unreleased)).ToListAsync(ct);
        return new(period.EvaluatedAtUtc, from, today,
            new(days.Sum(d => d.Present), days.Sum(d => d.Late), days.Sum(d => d.Absent), days.Sum(d => d.Excused), days.Sum(d => d.Unrecorded), days.Sum(d => d.Unattributed), days.Sum(d => d.Legacy), days.Sum(d => d.Review)),
            new(dueDays.Sum(d => d.Missing), dueDays.Sum(d => d.AwaitingGrade), dueDays.Sum(d => d.Unreleased), dueDays.Sum(d => d.Returned)),
            trend, new() { Items = rows, PageNumber = request.PageNumber, PageSize = request.PageSize, TotalCount = totalClasses },
            awaiting, unreleased, mentorQueue, LearningMonitoringQueries.EligibilityNote)
        { Dashboard = request.IncludeDashboard ? await MonitoringDashboardQueries.Read(db, request, period, rows.Select(r => r.ClassId).ToArray(), ct) : null, AttentionCounts = attention, Context = period.Context(request), QueueAvailable = !request.HopeAudience, QueueContext = request.HopeAudience ? null : new("CurrentGradingQueue", period.EvaluatedAtUtc, null, null, request.ProgramId, request.CourseId, request.ClassId, "Asia/Ho_Chi_Minh", "monitoring-v4", true) };
    }
}
