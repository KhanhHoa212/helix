using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Responses;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Dashboard.DTOs;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;
namespace Helix.Application.Features.Dashboard.Queries.GetMonitoringEvidence;

public class GetMonitoringEvidenceQueryHandler(IApplicationDbContext db, ICurrentUserService currentUser, IDateTimeService clock)
    : IRequestHandler<GetMonitoringEvidenceQuery, MonitoringEvidenceDto>
{
    public async Task<MonitoringEvidenceDto> Handle(GetMonitoringEvidenceQuery request, CancellationToken ct)
    {
        request = request with { AudienceStudents = await MonitoringQueries.AuthorizeAsync(db, currentUser, request, ct) };
        await MonitoringQueries.ValidateHierarchyAsync(db, request, ct);
        if (request.SessionId.HasValue && !await db.Sessions.AsNoTracking()
            .AnyAsync(s => s.Id == request.SessionId && s.ClassId == request.ClassId, ct))
            throw new ValidationException("Session", "The selected session is outside this class.", "MONITORING_SCOPE_MISMATCH");
        var period = MonitoringPeriod.Resolve(request, clock.UtcNow);
        var a = LearningMonitoringQueries.Attendance(db, request, period.From, period.To, period.EndLocalTime);
        if (request.SessionId.HasValue) a = a.Where(r => r.SessionId == request.SessionId);
        var w = LearningMonitoringQueries.Assignments(db, request, period.FromUtc, period.UntilUtc);
        var attendance = new AttendanceCountsDto(await a.CountAsync(r => r.Status == AttendanceStatus.Present, ct),
            await a.CountAsync(r => r.Status == AttendanceStatus.Late, ct), await a.CountAsync(r => r.Status == AttendanceStatus.Absent, ct),
            await a.CountAsync(r => r.Status == AttendanceStatus.Excused, ct), await a.CountAsync(r => r.Status == null, ct), await a.CountAsync(r => r.HasUnattributedRecord, ct), await a.CountAsync(r => r.HasLegacyRecord, ct), await a.CountAsync(r => r.NeedsReview, ct));
        var assignments = new AssignmentCountsDto(await w.CountAsync(r => r.Missing, ct), await w.CountAsync(r => r.AwaitingGrade, ct),
            await w.CountAsync(r => r.Unreleased, ct), await w.CountAsync(r => r.Returned, ct));
        var scores = w.Where(r => r.ReturnedScorePercent != null);
        var mean = await scores.AverageAsync(r => r.ReturnedScorePercent, ct);
        var samples = await scores.CountAsync(ct);
        var low = await scores.CountAsync(r => r.ReturnedScorePercent < MonitoringDashboardQueries.LowScorePercent, ct);
        var cumulative = await LearningMonitoringQueries.Attendance(db, request, new DateOnly(1900, 1, 1), period.To, period.EndLocalTime).CountAsync(r => r.Status == AttendanceStatus.Absent, ct);
        var limit = request.ClassId.HasValue && request.StudentId.HasValue ? await db.CourseAttendancePolicies.Where(p => db.Classes.Any(c => c.Id == request.ClassId && c.CourseId == p.CourseId)).Select(p => p.MaxAbsences).SingleOrDefaultAsync(ct) : null;
        a = request.Problem switch
        {
            "Unrecorded" => a.Where(r => r.Status == null),
            "Absent" => a.Where(r => r.Status == AttendanceStatus.Absent),
            "Present" => a.Where(r => r.Status == AttendanceStatus.Present || r.Status == AttendanceStatus.Late),
            "Recorded" => a.Where(r => r.Status != null),
            _ => a
        };
        w = request.Problem switch
        {
            "MissingWork" => w.Where(r => r.Missing),
            "Submitted" => w.Where(r => !r.Missing),
            "Returned" => w.Where(r => r.Returned),
            "LowScore" => w.Where(r => r.ReturnedScorePercent < MonitoringDashboardQueries.LowScorePercent),
            "AwaitingGrade" => w.Where(r => r.AwaitingGrade),
            "Unreleased" => w.Where(r => r.Unreleased),
            _ => w
        };
        var skip = (request.PageNumber - 1) * request.PageSize;
        if (request.Kind == "attendance")
        {
            var rows = await (from r in a
                              join u in db.Users.AsNoTracking() on r.StudentId equals u.Id
                              join c in db.Classes.AsNoTracking() on r.ClassId equals c.Id
                              orderby r.Date descending, r.StartTime, r.SessionId, r.StudentId
                              select new MonitoringAttendanceRowDto(r.SessionId, r.StudentId, u.FullName, r.Title, r.Date, r.StartTime, r.EndTime,
                                  r.Status == null ? null : r.Status == AttendanceStatus.Present ? "Present" : r.Status == AttendanceStatus.Late ? "Late" : r.Status == AttendanceStatus.Absent ? "Absent" : "Excused", r.HasLegacyRecord, r.RecordedAt, request.HopeAudience ? null : r.RecordedById, request.HopeAudience ? null : r.RecorderName, r.RecordingSource) { ClassId = c.Id, ClassName = c.Name })
                .Skip(skip).Take(request.PageSize).ToListAsync(ct);
            return new(period.Context(request), attendance, assignments, new()
            {
                Items = rows,
                TotalCount = await a.CountAsync(ct),
                PageNumber = request.PageNumber,
                PageSize = request.PageSize
            }, null) { PublishedMeanPercent = mean, PublishedResults = samples, LowResults = low, CumulativeAbsences = cumulative, AbsenceLimit = limit };
        }
        var workRows = await (from r in w
                              join u in db.Users.AsNoTracking() on r.StudentId equals u.Id
                              join c in db.Classes.AsNoTracking() on r.ClassId equals c.Id
                              orderby r.Deadline descending, r.AssignmentId, r.StudentId
                              select new MonitoringAssignmentRowDto(r.AssignmentId, r.StudentId, u.FullName, r.Title, r.Deadline, r.SubmissionId, r.SubmittedAt,
                                  r.Missing ? "Missing" : r.AwaitingGrade ? "AwaitingGrade" : r.Unreleased ? "Unreleased" : "Returned", r.ReturnedScorePercent, r.ReturnedFeedback) { ClassId = c.Id, ClassName = c.Name })
            .Skip(skip).Take(request.PageSize).ToListAsync(ct);
        return new(period.Context(request), attendance, assignments, null, new()
        {
            Items = workRows,
            TotalCount = await w.CountAsync(ct),
            PageNumber = request.PageNumber,
            PageSize = request.PageSize
        }) { PublishedMeanPercent = mean, PublishedResults = samples, LowResults = low, CumulativeAbsences = cumulative, AbsenceLimit = limit };
    }
}
