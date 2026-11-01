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
        request = request with { AudienceStudents = await MonitoringQueries.AuthorizeAsync(db, currentUser, request, ct) };
        await MonitoringQueries.ValidateHierarchyAsync(db, request, ct);
        var period = MonitoringPeriod.Resolve(request, clock.UtcNow);
        var from = period.From; var today = period.To;
        var attendance = LearningMonitoringQueries.Attendance(db, request, from, today, period.EndLocalTime);
        var assignments = LearningMonitoringQueries.Assignments(db, request, period.FromUtc, period.UntilUtc);
        var scopedClassIds = MonitoringQueries.Classes(db, request).Select(c => c.Id);
        var activeEnrollments = db.Enrollments.AsNoTracking().Where(e => e.Status == EnrollmentStatus.Active && scopedClassIds.Contains(e.ClassId)
            && (!request.StudentId.HasValue || e.StudentId == request.StudentId));
        if (request.AudienceStudents != null) { var allowed = request.AudienceStudents; activeEnrollments = activeEnrollments.Where(e => allowed.Contains(e.StudentId)); }
        // Union of scalar evidence then one aggregate: no per-student queries or repeated correlated counts.
        var people = attendance.Select(a => new
        {
            a.ClassId,
            a.StudentId,
            Present = a.Status == AttendanceStatus.Present ? 1 : 0,
            Late = a.Status == AttendanceStatus.Late ? 1 : 0,
            Absent = a.Status == AttendanceStatus.Absent ? 1 : 0,
            Excused = a.Status == AttendanceStatus.Excused ? 1 : 0,
            Unrecorded = a.Status == null ? 1 : 0,
            Unattributed = a.HasUnattributedRecord ? 1 : 0, Legacy = a.HasLegacyRecord ? 1 : 0, Review = a.NeedsReview ? 1 : 0,
            Low = 0,
            Missing = 0,
            AwaitingGrade = 0,
            Unreleased = 0,
            Returned = 0
        }).Concat(assignments.Select(a => new
        {
            a.ClassId,
            a.StudentId,
            Present = 0,
            Late = 0,
            Absent = 0,
            Excused = 0,
            Unrecorded = 0, Unattributed = 0, Legacy = 0, Review = 0,
            Low = a.ReturnedScorePercent < MonitoringDashboardQueries.LowScorePercent ? 1 : 0,
            Missing = a.Missing ? 1 : 0,
            AwaitingGrade = a.AwaitingGrade ? 1 : 0,
            Unreleased = a.Unreleased ? 1 : 0,
            Returned = a.Returned ? 1 : 0
        })).Concat(activeEnrollments
                .Select(e => new
                {
                    e.ClassId,
                    e.StudentId,
                    Present = 0,
                    Late = 0,
                    Absent = 0,
                    Excused = 0,
                    Unrecorded = 0, Unattributed = 0, Legacy = 0, Review = 0,
                    Low = 0,
            Missing = 0,
                    AwaitingGrade = 0,
                    Unreleased = 0,
                    Returned = 0
                }))
            .GroupBy(a => new { a.ClassId, a.StudentId }).Select(g => new
            {
                g.Key.ClassId,
                g.Key.StudentId,
                Present = g.Sum(a => a.Present),
                Late = g.Sum(a => a.Late),
                Absent = g.Sum(a => a.Absent),
                Excused = g.Sum(a => a.Excused),
                Unrecorded = g.Sum(a => a.Unrecorded),
                Unattributed = g.Sum(a => a.Unattributed), Legacy = g.Sum(a => a.Legacy), Review = g.Sum(a => a.Review),
                Low = g.Sum(a => a.Low),
                Missing = g.Sum(a => a.Missing),
                AwaitingGrade = g.Sum(a => a.AwaitingGrade),
                Unreleased = g.Sum(a => a.Unreleased),
                Returned = g.Sum(a => a.Returned)
            });
        var rows = from p in people
                   join u in db.Users.AsNoTracking() on p.StudentId equals u.Id
                   join c in MonitoringQueries.Classes(db, request) on p.ClassId equals c.Id
                   select new
                   {
                       p.StudentId,
                       p.ClassId,
                       Name = u.FullName,
                       ClassName = c.Name,
                       CourseName = c.Course.Name,
                       ProgramName = c.Course.Program.Name,
                       p.Present,
                       p.Late,
                       p.Absent,
                       p.Excused,
                       p.Unrecorded, p.Unattributed, p.Legacy, p.Review,
                       p.Low, p.Missing,
                       p.AwaitingGrade,
                       p.Unreleased,
                       p.Returned
                   };
        if (!string.IsNullOrWhiteSpace(request.Search))
        {
            var term = request.Search.Trim().ToLower();
            var numeric = long.TryParse(term.TrimStart('#'), out var studentId);
            rows = rows.Where(r => r.Name.ToLower().Contains(term) || numeric && r.StudentId == studentId);
        }
        var flagged = MonitoringDashboardQueries.AttentionPairs(db, request with { Problem = null }, period);
        if (!string.IsNullOrWhiteSpace(request.Search))
        {
            var term = request.Search.Trim().ToLower();
            var numeric = long.TryParse(term.TrimStart('#'), out var studentId);
            flagged = flagged.Where(p => db.Users.Any(u => u.Id == p.StudentId &&
                (u.FullName.ToLower().Contains(term) || numeric && u.Id == studentId)));
        }
        // Reports use summaries and rows, not the UI facet counts on every page.
        var attention = !request.IncludeFacetCounts ? new Dictionary<string, int>() : new Dictionary<string, int>
        {
            ["Attention"] = await flagged.CountAsync(ct),
            ["All"] = await rows.CountAsync(ct),
            ["Absent"] = await rows.CountAsync(r => r.Absent > 0, ct),
            ["Unrecorded"] = await rows.CountAsync(r => r.Unrecorded > 0, ct),
            ["MissingWork"] = await rows.CountAsync(r => r.Missing > 0, ct),
            ["NoEvidence"] = await rows.CountAsync(r => r.Present + r.Late + r.Absent + r.Excused + r.Unrecorded + r.Missing + r.AwaitingGrade + r.Unreleased + r.Returned == 0, ct)
        };
        rows = request.Problem switch
        {
            "Attention" => rows.Where(r => flagged.Any(p => p.ClassId == r.ClassId && p.StudentId == r.StudentId)),
            "Absent" => rows.Where(r => r.Absent > 0),
            "Unrecorded" => rows.Where(r => r.Unrecorded > 0),
            "MissingWork" => rows.Where(r => r.Missing > 0),
            "NoEvidence" => rows.Where(r => r.Present + r.Late + r.Absent + r.Excused + r.Unrecorded + r.Missing + r.AwaitingGrade + r.Unreleased + r.Returned == 0),
            _ => rows
        };
        var total = await rows.CountAsync(ct);
        var unique = await rows.Select(r => r.StudentId).Distinct().CountAsync(ct);
        var withEvidence = await rows.Where(r => r.Present + r.Late + r.Absent + r.Excused + r.Unrecorded + r.Missing + r.AwaitingGrade + r.Unreleased + r.Returned > 0).Select(r => r.StudentId).Distinct().CountAsync(ct);
        var summary = new MonitoringStudentSummaryDto(unique, total,
            await rows.SumAsync(r => r.Absent, ct), await rows.SumAsync(r => r.Missing, ct), await rows.SumAsync(r => r.Unrecorded, ct),
            withEvidence, unique - withEvidence);
        var ordered = request.Sort switch
        {
            "name" => rows.OrderBy(r => r.Name).ThenBy(r => r.StudentId).ThenBy(r => r.ClassId),
            "missing" => rows.OrderByDescending(r => r.Missing).ThenBy(r => r.Name).ThenBy(r => r.StudentId).ThenBy(r => r.ClassId),
            "unrecorded" => rows.OrderByDescending(r => r.Unrecorded).ThenBy(r => r.Name).ThenBy(r => r.StudentId).ThenBy(r => r.ClassId),
            _ => rows.OrderByDescending(r => r.Absent).ThenByDescending(r => r.Missing).ThenBy(r => r.Name).ThenBy(r => r.StudentId).ThenBy(r => r.ClassId)
        };
        var page = await ordered.Skip((request.PageNumber - 1) * request.PageSize).Take(request.PageSize)
            .Select(r => new StudentLearningEvidenceDto(r.StudentId, r.Name, r.ClassId, r.ClassName, r.CourseName, r.ProgramName,
                new(r.Present, r.Late, r.Absent, r.Excused, r.Unrecorded, r.Unattributed, r.Legacy, r.Review), new(r.Missing, r.AwaitingGrade, r.Unreleased, r.Returned), r.Present + r.Late + r.Absent + r.Excused + r.Unrecorded + r.Missing + r.AwaitingGrade + r.Unreleased + r.Returned > 0) { LowResults = r.Low }).ToListAsync(ct);
        return new(period.EvaluatedAtUtc, from, today, new() { Items = page, PageNumber = request.PageNumber, PageSize = request.PageSize, TotalCount = total },
            LearningMonitoringQueries.EligibilityNote)
        { AttentionCounts = attention, Context = period.Context(request), Summary = summary };
    }
}
