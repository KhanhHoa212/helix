using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Attendance;
using Helix.Application.Features.HopeSchool.Classes;
using Helix.Application.Features.HopeSchool.Reports;
using Helix.Application.Features.Sessions;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.HopeSchool.Overview;

// ── GET /api/hope-school/today ──────────────────────────────────────

public sealed record GetHopeTodayQuery : IRequest<HopeTodayDto>;

/// <summary>
/// Lessons of visible classes today (Vietnam time); when nothing is scheduled today, the next
/// upcoming lessons instead. Room links follow BR-18 like everywhere else.
/// </summary>
public class GetHopeTodayQueryHandler(
    IApplicationDbContext context, ICurrentUserService currentUser, IDateTimeService clock)
    : IRequestHandler<GetHopeTodayQuery, HopeTodayDto>
{
    /// <summary>Matches the height of the attention widget beside it on the dashboard.</summary>
    public const int Limit = 5;

    public async Task<HopeTodayDto> Handle(GetHopeTodayQuery request, CancellationToken cancellationToken)
    {
        await HopeSchoolClassAccess.RequireActorAsync(context, currentUser, cancellationToken);
        var utcNow = clock.UtcNow;
        var (today, time) = HopeClassCards.LocalNow(utcNow);
        var visibleIds = HopeSchoolClassAccess.VisibleClasses(context).Select(c => c.Id);
        var scheduled = context.Sessions.AsNoTracking()
            .Where(s => visibleIds.Contains(s.ClassId) && s.Status != SessionStatus.Cancelled);

        var rows = await Project(scheduled.Where(s => s.SessionDate == today), cancellationToken);
        var isToday = rows.Count > 0;
        if (!isToday)
            rows = await Project(scheduled.Where(s => s.SessionDate > today), cancellationToken);

        return new HopeTodayDto(isToday, rows.Select(r =>
        {
            var open = SessionJoinWindow.CanJoin(r.SessionDate, r.StartTime, utcNow)
                && !SessionJoinWindow.HasEnded(r.SessionDate, r.EndTime, utcNow);
            return new HopeTodaySessionDto(
                r.Id, r.ClassId, r.ClassName, r.CourseName, r.MentorName, r.SessionDate, r.StartTime, r.EndTime,
                r.Title, HopeSessionStatus.Of(r.Status, r.SessionDate, r.StartTime, r.EndTime, utcNow),
                open ? r.MeetingLink : null, !string.IsNullOrWhiteSpace(r.MeetingLink), r.HopeStudents);
        }).ToList());
    }

    private async Task<List<TodayRow>> Project(IQueryable<Session> sessions, CancellationToken cancellationToken)
    {
        var hopeIds = HopeSchoolStudentScope.StudentIds(context);
        return await sessions
            .OrderBy(s => s.SessionDate).ThenBy(s => s.StartTime).ThenBy(s => s.Id)
            .Take(Limit)
            .Select(s => new TodayRow
            {
                Id = s.Id,
                ClassId = s.ClassId,
                ClassName = s.Class.Name,
                CourseName = s.Class.Course.Name,
                MentorName = s.Mentor != null ? s.Mentor.FullName : null,
                SessionDate = s.SessionDate,
                StartTime = s.StartTime,
                EndTime = s.EndTime,
                Title = s.Title,
                Status = s.Status,
                MeetingLink = s.MeetingLink,
                HopeStudents = s.Class.Enrollments.Count(e =>
                    e.Status == EnrollmentStatus.Active && hopeIds.Contains(e.StudentId)),
            })
            .ToListAsync(cancellationToken);
    }

    private sealed class TodayRow
    {
        public long Id { get; init; }
        public long ClassId { get; init; }
        public string ClassName { get; init; } = "";
        public string CourseName { get; init; } = "";
        public string? MentorName { get; init; }
        public DateOnly SessionDate { get; init; }
        public TimeOnly StartTime { get; init; }
        public TimeOnly EndTime { get; init; }
        public string? Title { get; init; }
        public SessionStatus Status { get; init; }
        public string? MeetingLink { get; init; }
        public int HopeStudents { get; init; }
    }
}

// ── GET /api/hope-school/attention ──────────────────────────────────

public sealed record GetHopeAttentionQuery : IRequest<HopeAttentionDto>;

/// <summary>
/// Hope students of running classes who are over the 20% absence allowance. Uses the report builder, one program at a time, so the figures match the
/// class workspace exactly.
/// </summary>
public class GetHopeAttentionQueryHandler(
    IApplicationDbContext context, ICurrentUserService currentUser, IDateTimeService clock)
    : IRequestHandler<GetHopeAttentionQuery, HopeAttentionDto>
{
    private const int Limit = 20;

    public async Task<HopeAttentionDto> Handle(GetHopeAttentionQuery request, CancellationToken cancellationToken)
    {
        await HopeSchoolClassAccess.RequireActorAsync(context, currentUser, cancellationToken);
        var running = await HopeSchoolClassAccess.VisibleClasses(context)
            .Where(c => c.Status == ClassStatus.InProgress)
            .Select(c => new { c.Id, c.Course.ProgramId })
            .ToListAsync(cancellationToken);
        if (running.Count == 0) return new HopeAttentionDto(0, []);

        var classIds = running.Select(c => c.Id).ToHashSet();
        var programIds = running.Select(c => c.ProgramId).Distinct().ToArray();
        var programs = await context.Programs.AsNoTracking()
            .Where(p => programIds.Contains(p.Id))
            .OrderBy(p => p.Id)
            .ToListAsync(cancellationToken);

        var items = new List<HopeAttentionItemDto>();
        foreach (var program in programs)
        {
            var report = await HopeSchoolProgramReportBuilder.BuildAsync(
                context, program, clock.UtcNow, cancellationToken);
            foreach (var cls in report.Classes.Where(c => classIds.Contains(c.ClassId)))
            foreach (var row in cls.Students)
            {
                if (!row.Absence.ExceedsLimit) continue;
                items.Add(new HopeAttentionItemDto(
                    row.StudentId, row.FullName, cls.ClassId, cls.ClassName, row.Absence, row.Assignments));
            }
        }

        // Most urgent first: furthest over the absence allowance.
        var ordered = items
            .OrderByDescending(i => i.Absence.Absences - i.Absence.AllowedAbsences)
            .ThenByDescending(i => i.Absence.Absences)
            .ThenBy(i => i.FullName)
            .ThenBy(i => i.StudentId)
            .ToList();
        return new HopeAttentionDto(ordered.Count, ordered.Take(Limit).ToList());
    }
}

// ── Student history, class by class (attendance, gradebook) ─────────

internal static class HopeStudentHistory
{
    /// <summary>The Hope student's enrollments in classes Hope School may see, or 404.</summary>
    public static async Task<List<Enrollment>> LoadEnrollmentsAsync(
        IApplicationDbContext context, long studentId, CancellationToken cancellationToken)
    {
        var isHopeStudent = await HopeSchoolStudentScope.StudentIds(context)
            .AnyAsync(id => id == studentId, cancellationToken);
        if (!isHopeStudent)
            throw new NotFoundException(nameof(User), studentId, "HOPE_STUDENT_NOT_FOUND");

        var visibleIds = HopeSchoolClassAccess.VisibleClasses(context).Select(c => c.Id);
        return await context.Enrollments.AsNoTracking()
            .Where(e => e.StudentId == studentId && visibleIds.Contains(e.ClassId))
            .ToListAsync(cancellationToken);
    }

    public sealed record ClassInfo(long Id, string Name, string CourseName, string ProgramName);

    public static async Task<Dictionary<long, ClassInfo>> ClassesAsync(
        IApplicationDbContext context, long[] classIds, CancellationToken cancellationToken) =>
        await context.Classes.AsNoTracking()
            .Where(c => classIds.Contains(c.Id))
            .Select(c => new ClassInfo(c.Id, c.Name, c.Course.Name, c.Course.Program.Name))
            .ToDictionaryAsync(c => c.Id, cancellationToken);

    /// <summary>
    /// Current classes (an active enrollment) first, then past ones by when the student
    /// joined, newest first.
    /// </summary>
    public static List<long> OrderClasses(List<Enrollment> enrollments) =>
        enrollments
            .GroupBy(e => e.ClassId)
            .OrderByDescending(g => g.Any(e => e.Status == EnrollmentStatus.Active))
            .ThenByDescending(g => g.Max(e => e.EnrolledAt))
            .ThenBy(g => g.Key)
            .Select(g => g.Key)
            .ToList();
}

public sealed record GetHopeStudentAttendanceQuery(long StudentId) : IRequest<HopeStudentAttendanceDto>;

/// <summary>
/// Attendance of a Hope student, class by class: each class has its own rate, the 20% absence
/// rule (current classes) and every held lesson the student was expected at.
/// </summary>
public class GetHopeStudentAttendanceQueryHandler(
    IApplicationDbContext context, ICurrentUserService currentUser, IDateTimeService clock)
    : IRequestHandler<GetHopeStudentAttendanceQuery, HopeStudentAttendanceDto>
{
    private const int MaxRowsPerClass = 200;

    public async Task<HopeStudentAttendanceDto> Handle(GetHopeStudentAttendanceQuery request, CancellationToken cancellationToken)
    {
        await HopeSchoolClassAccess.RequireActorAsync(context, currentUser, cancellationToken);
        var enrollments = await HopeStudentHistory.LoadEnrollmentsAsync(context, request.StudentId, cancellationToken);
        var classIds = enrollments.Select(e => e.ClassId).Distinct().ToArray();
        var now = new DateTimeOffset(DateTime.SpecifyKind(clock.UtcNow, DateTimeKind.Utc));

        var sessions = (await context.Sessions.AsNoTracking()
                .Where(s => classIds.Contains(s.ClassId) && s.Status != SessionStatus.Cancelled)
                .Select(s => new { s.Id, s.ClassId, s.SessionDate, s.StartTime, s.EndTime, s.Title })
                .ToListAsync(cancellationToken))
            .Select(s => new
            {
                s.Id, s.ClassId, s.SessionDate, s.StartTime, s.EndTime, s.Title,
                StartsAt = AttendanceWindow.StartsAt(s.SessionDate, s.StartTime),
            })
            .ToList();
        var heldIds = sessions.Where(s => s.StartsAt <= now).Select(s => s.Id).ToArray();
        var records = (await context.AttendanceRecords.AsNoTracking()
                .Where(r => heldIds.Contains(r.SessionId) && r.StudentId == request.StudentId)
                .Select(r => new { r.SessionId, r.Status, r.Note })
                .ToListAsync(cancellationToken))
            .ToDictionary(r => r.SessionId);
        var info = await HopeStudentHistory.ClassesAsync(context, classIds, cancellationToken);

        var classes = new List<HopeClassAttendanceDto>();
        foreach (var classId in HopeStudentHistory.OrderClasses(enrollments))
        {
            var classEnrollments = enrollments.Where(e => e.ClassId == classId).ToList();
            var isCurrent = classEnrollments.Any(e => e.Status == EnrollmentStatus.Active);
            var classSessions = sessions.Where(s => s.ClassId == classId).ToList();

            int present = 0, late = 0, absent = 0, excused = 0, notRecorded = 0;
            var rows = new List<HopeAttendanceLogRowDto>();
            foreach (var s in classSessions.Where(s => s.StartsAt <= now))
            {
                var hasRecord = records.TryGetValue(s.Id, out var record);
                // Same expectation rule as the report: enrolled at the start, or already recorded.
                if (!hasRecord && !classEnrollments.Any(e => AttendanceRoster.Includes(e, s.StartsAt)))
                    continue;

                switch (hasRecord ? record!.Status : (AttendanceStatus?)null)
                {
                    case AttendanceStatus.Present: present++; break;
                    case AttendanceStatus.Late: late++; break;
                    case AttendanceStatus.Absent: absent++; break;
                    case AttendanceStatus.Excused: excused++; break;
                    default: notRecorded++; break;
                }
                rows.Add(new HopeAttendanceLogRowDto(
                    s.Id, s.SessionDate, s.StartTime, s.EndTime, s.Title,
                    hasRecord ? record!.Status.ToString() : "NotRecorded", record?.Note));
            }

            var counted = present + late + absent;
            var summary = new AttendanceFigures(present, late, absent, excused, notRecorded,
                counted == 0 ? null : Math.Round((decimal)(present + late) / counted, 4));
            // The 20% rule applies while the student is in the class: held lessons they were
            // expected at plus every lesson still scheduled.
            var absence = isCurrent
                ? HopeSchoolAttendancePolicy.Evaluate(rows.Count + classSessions.Count(s => s.StartsAt > now), absent)
                : null;
            var newestFirst = rows
                .OrderByDescending(r => r.Date).ThenByDescending(r => r.StartTime).ThenByDescending(r => r.SessionId)
                .ToList();
            var c = info.GetValueOrDefault(classId) ?? new HopeStudentHistory.ClassInfo(classId, "", "", "");
            classes.Add(new HopeClassAttendanceDto(
                classId, c.Name, c.CourseName, c.ProgramName, isCurrent, summary, absence,
                newestFirst.Take(MaxRowsPerClass).ToList(), newestFirst.Count > MaxRowsPerClass));
        }

        return new HopeStudentAttendanceDto(classes);
    }
}

public sealed record GetHopeStudentGradebookQuery(long StudentId) : IRequest<HopeStudentGradebookDto>;

/// <summary>
/// Results of a Hope student, class by class: completion over the assignments due while
/// the student was in the class (assignments due after a transfer out are not counted), each result
/// as the student may see it, plus valid placement test results.
/// </summary>
public class GetHopeStudentGradebookQueryHandler(
    IApplicationDbContext context, ICurrentUserService currentUser, IDateTimeService clock)
    : IRequestHandler<GetHopeStudentGradebookQuery, HopeStudentGradebookDto>
{
    private const int MaxRowsPerClass = 200;
    private const int MaxPlacements = 20;

    public async Task<HopeStudentGradebookDto> Handle(GetHopeStudentGradebookQuery request, CancellationToken cancellationToken)
    {
        await HopeSchoolClassAccess.RequireActorAsync(context, currentUser, cancellationToken);
        var enrollments = await HopeStudentHistory.LoadEnrollmentsAsync(context, request.StudentId, cancellationToken);
        var classIds = enrollments.Select(e => e.ClassId).Distinct().ToArray();
        var now = new DateTimeOffset(DateTime.SpecifyKind(clock.UtcNow, DateTimeKind.Utc));

        var assignments = await context.Assignments.AsNoTracking()
            .Where(a => classIds.Contains(a.ClassId) && a.Status != AssignmentStatus.Draft)
            .Select(a => new
            {
                a.Id, a.ClassId, a.Title, a.Deadline, a.MaxScore, a.ShowScoreImmediately, a.ShowFeedbackImmediately,
            })
            .ToListAsync(cancellationToken);
        var assignmentIds = assignments.Select(a => a.Id).ToArray();
        var submissions = await context.Submissions.AsNoTracking()
            .Where(s => assignmentIds.Contains(s.AssignmentId) && s.StudentId == request.StudentId)
            .Select(s => new
            {
                s.AssignmentId, s.AttemptNumber, s.Status, s.SubmittedAt,
                Grade = s.Grades.Where(g => g.IsCurrent).Select(g => new { g.Score, g.Feedback }).FirstOrDefault(),
            })
            .ToListAsync(cancellationToken);
        var info = await HopeStudentHistory.ClassesAsync(context, classIds, cancellationToken);

        var classes = new List<HopeClassGradebookDto>();
        foreach (var classId in HopeStudentHistory.OrderClasses(enrollments))
        {
            var classEnrollments = enrollments.Where(e => e.ClassId == classId).ToList();
            int due = 0, submitted = 0;
            var rows = new List<HopeGradebookRowDto>();
            foreach (var a in assignments.Where(a => a.ClassId == classId))
            {
                var attempts = submissions.Where(s => s.AssignmentId == a.Id).OrderByDescending(s => s.AttemptNumber).ToList();
                var latest = attempts.FirstOrDefault(s =>
                        HopeSchoolProgramReportBuilder.CountedSubmissionStatuses.Contains(s.Status))
                    ?? attempts.FirstOrDefault();
                var counted = latest is not null
                    && HopeSchoolProgramReportBuilder.CountedSubmissionStatuses.Contains(latest.Status);
                // Due only when the student was a member of the class at the deadline (same rule as
                // attendance), so assignments due after a transfer out are not theirs.
                var isDue = a.Deadline <= now
                    && classEnrollments.Any(e => AttendanceRoster.Includes(e, a.Deadline));
                // Only what is the student's: submitted, or due while they were in the class.
                if (!counted && !isDue) continue;
                if (isDue) { due++; if (counted) submitted++; }

                var returned = latest?.Status == SubmissionStatus.Returned;
                var grade = counted ? latest!.Grade : null;
                rows.Add(new HopeGradebookRowDto(
                    a.Id, a.Title, a.Deadline, a.MaxScore,
                    counted ? latest!.Status.ToString() : "Missing",
                    counted ? latest!.SubmittedAt : null,
                    grade is not null && (a.ShowScoreImmediately || returned) ? grade.Score : null,
                    grade is not null && (a.ShowFeedbackImmediately || returned) && !string.IsNullOrWhiteSpace(grade.Feedback)
                        ? grade.Feedback
                        : null));
            }

            var newestFirst = rows.OrderByDescending(r => r.Deadline).ThenByDescending(r => r.AssignmentId).ToList();
            var c = info.GetValueOrDefault(classId) ?? new HopeStudentHistory.ClassInfo(classId, "", "", "");
            classes.Add(new HopeClassGradebookDto(
                classId, c.Name, c.CourseName, c.ProgramName,
                enrollments.Any(e => e.ClassId == classId && e.Status == EnrollmentStatus.Active),
                new AssignmentFigures(due, submitted, due == 0 ? null : Math.Round((decimal)submitted / due, 4)),
                newestFirst.Take(MaxRowsPerClass).ToList(), newestFirst.Count > MaxRowsPerClass));
        }

        // Same validity filter as the coordinator's placement history.
        var placements = await context.AssessmentResults.AsNoTracking()
            .Where(r => r.StudentId == request.StudentId && r.UsedForMatching
                && r.Assessment.Purpose == AssessmentPurpose.Placement
                && (r.Attempt.Status == AttemptStatus.Graded || r.Attempt.Status == AttemptStatus.Expired)
                && r.MaxScore > 0 && r.TotalScore >= 0 && r.TotalScore <= r.MaxScore
                && r.Percent >= 0 && r.Percent <= 100)
            .OrderByDescending(r => r.CreatedAt).ThenByDescending(r => r.Id)
            .Take(MaxPlacements)
            .Select(r => new HopePlacementResultDto(
                r.AttemptId, r.Assessment.Title, r.TotalScore, r.MaxScore, r.Percent,
                r.SuggestedLevel.ToString(), r.CefrLevel.ToString(), r.CreatedAt))
            .ToListAsync(cancellationToken);

        return new HopeStudentGradebookDto(classes, placements);
    }
}
