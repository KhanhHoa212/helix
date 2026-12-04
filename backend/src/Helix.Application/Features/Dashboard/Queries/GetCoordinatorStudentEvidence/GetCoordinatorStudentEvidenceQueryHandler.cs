using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Dashboard.DTOs;
using Helix.Application.Features.Sessions;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Dashboard.Queries.GetCoordinatorStudentEvidence;

public class GetCoordinatorStudentEvidenceQueryHandler(IApplicationDbContext db, ICurrentUserService currentUser, IDateTimeService clock)
    : IRequestHandler<GetCoordinatorStudentEvidenceQuery, CoordinatorStudentEvidenceDto>
{
    public async Task<CoordinatorStudentEvidenceDto> Handle(GetCoordinatorStudentEvidenceQuery request, CancellationToken ct)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(db, currentUser, ct);
        var view = MonitoringQueries.LearningReader(actor);
        var scopeClassIds = MonitoringQueries.LearningClasses(db, request, view).Select(c => c.Id);
        var students = MonitoringQueries.LearningStudents(db, view);
        var localNow = SessionJoinWindow.LocalNow(clock.UtcNow);
        var today = DateOnly.FromDateTime(localNow);
        var from = today.AddDays(-(((int)today.DayOfWeek + 6) % 7) - 7 * (request.Weeks - 1));
        var fromUtc = new DateTimeOffset(from.ToDateTime(TimeOnly.MinValue), TimeSpan.FromHours(7)).ToUniversalTime();
        var now = new DateTimeOffset(DateTime.SpecifyKind(clock.UtcNow, DateTimeKind.Utc));
        var attendance = LearningMonitoringQueries.Attendance(db, scopeClassIds, from, today, TimeOnly.FromDateTime(localNow));
        var assignments = LearningMonitoringQueries.Assignments(db, scopeClassIds, fromUtc, now);
        if (students is not null)
        {
            attendance = attendance.Where(r => students.Contains(r.StudentId));
            assignments = assignments.Where(r => students.Contains(r.StudentId));
        }
        // Union of scalar evidence then one aggregate: no per-student queries or repeated correlated counts.
        var people = attendance.Select(a => new
            {
                a.ClassId, a.StudentId, Present = a.Status == AttendanceStatus.Present ? 1 : 0,
                Late = a.Status == AttendanceStatus.Late ? 1 : 0, Absent = a.Status == AttendanceStatus.Absent ? 1 : 0,
                Excused = a.Status == AttendanceStatus.Excused ? 1 : 0, Unrecorded = a.Status == null ? 1 : 0,
                Missing = 0, AwaitingGrade = 0, Unreleased = 0, Returned = 0
            }).Concat(assignments.Select(a => new
            {
                a.ClassId, a.StudentId, Present = 0, Late = 0, Absent = 0, Excused = 0, Unrecorded = 0,
                Missing = a.Missing ? 1 : 0, AwaitingGrade = a.AwaitingGrade ? 1 : 0, Unreleased = a.Unreleased ? 1 : 0, Returned = a.Returned ? 1 : 0
            })).GroupBy(a => new { a.ClassId, a.StudentId }).Select(g => new
            {
                g.Key.ClassId, g.Key.StudentId, Present = g.Sum(a => a.Present), Late = g.Sum(a => a.Late), Absent = g.Sum(a => a.Absent),
                Excused = g.Sum(a => a.Excused), Unrecorded = g.Sum(a => a.Unrecorded), Missing = g.Sum(a => a.Missing),
                AwaitingGrade = g.Sum(a => a.AwaitingGrade), Unreleased = g.Sum(a => a.Unreleased), Returned = g.Sum(a => a.Returned)
            });
        var rows = from p in people
                   join u in db.Users.AsNoTracking() on p.StudentId equals u.Id
                   join c in MonitoringQueries.LearningClasses(db, request, view) on p.ClassId equals c.Id
                   select new
                   {
                       p.StudentId, p.ClassId, Name = u.FullName, ClassName = c.Name, CourseName = c.Course.Name, ProgramName = c.Course.Program.Name,
                       p.Present, p.Late, p.Absent, p.Excused, p.Unrecorded, p.Missing, p.AwaitingGrade, p.Unreleased, p.Returned
                   };
        var skip = (request.PageNumber - 1) * request.PageSize;
        var page = await rows.OrderByDescending(r => r.Absent).ThenByDescending(r => r.Missing)
            .ThenBy(r => r.Name).ThenBy(r => r.StudentId).ThenBy(r => r.ClassId)
            .Skip(skip).Take(request.PageSize)
            .Select(r => new StudentLearningEvidenceDto(r.StudentId, r.Name, r.ClassId, r.ClassName, r.CourseName, r.ProgramName,
                new(r.Present, r.Late, r.Absent, r.Excused, r.Unrecorded), new(r.Missing, r.AwaitingGrade, r.Unreleased, r.Returned))).ToListAsync(ct);
        // Avoid executing the full attendance+assignment union a second time when the returned page already reveals TotalCount.
        var total = page.Count < request.PageSize && (request.PageNumber == 1 || page.Count > 0)
            ? skip + page.Count
            : await rows.CountAsync(ct);
        return new(clock.UtcNow, from, today, new() { Items = page, PageNumber = request.PageNumber, PageSize = request.PageSize, TotalCount = total },
            LearningMonitoringQueries.EligibilityNote);
    }
}
