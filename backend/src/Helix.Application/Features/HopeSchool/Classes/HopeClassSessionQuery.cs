using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Attendance;
using Helix.Application.Features.HopeSchool.Reports;
using Helix.Application.Features.Sessions;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.HopeSchool.Classes;

public sealed record GetHopeClassSessionQuery(long ClassId, long SessionId) : IRequest<HopeSessionDetailDto>;

/// <summary>
/// Read-only lesson view for Hope School: overview (room link per BR-18), attendance of every
/// expected student, assignments of the lesson with each student's result (score and feedback
/// only when the student may see them), and lesson + class materials.
/// </summary>
public class GetHopeClassSessionQueryHandler(
    IApplicationDbContext context, ICurrentUserService currentUser, IDateTimeService clock)
    : IRequestHandler<GetHopeClassSessionQuery, HopeSessionDetailDto>
{
    private const int MaxRows = 300; // bounded child lists of one class

    public async Task<HopeSessionDetailDto> Handle(GetHopeClassSessionQuery request, CancellationToken cancellationToken)
    {
        await HopeSchoolClassAccess.RequireActorAsync(context, currentUser, cancellationToken);
        var (classId, _) = await HopeSchoolClassAccess.LoadVisibleClassAsync(context, request.ClassId, cancellationToken);
        var utcNow = clock.UtcNow;
        var now = new DateTimeOffset(DateTime.SpecifyKind(utcNow, DateTimeKind.Utc));

        var session = await context.Sessions.AsNoTracking()
            .Where(s => s.Id == request.SessionId && s.ClassId == classId)
            .Select(s => new
            {
                s.Id, s.SessionDate, s.StartTime, s.EndTime, s.Title, s.Status, s.Notes, s.RecordingLink, s.MeetingLink,
                MentorName = s.Mentor != null ? s.Mentor.FullName : null,
            })
            .FirstOrDefaultAsync(cancellationToken)
            ?? throw new NotFoundException(nameof(Session), request.SessionId, "HOPE_SESSION_NOT_FOUND");

        // Same order as the slot list: date, start time, id.
        var number = await context.Sessions.AsNoTracking()
            .CountAsync(s => s.ClassId == classId
                && (s.SessionDate < session.SessionDate
                    || (s.SessionDate == session.SessionDate
                        && (s.StartTime < session.StartTime
                            || (s.StartTime == session.StartTime && s.Id <= session.Id)))),
                cancellationToken);

        var startsAt = AttendanceWindow.StartsAt(session.SessionDate, session.StartTime);
        var held = startsAt <= now && session.Status != SessionStatus.Cancelled;
        var roomOpen = SessionJoinWindow.CanJoin(session.SessionDate, session.StartTime, utcNow)
            && !SessionJoinWindow.HasEnded(session.SessionDate, session.EndTime, utcNow)
            && session.Status != SessionStatus.Cancelled;

        var hopeIds = HopeSchoolStudentScope.StudentIds(context);
        var enrollments = await context.Enrollments.AsNoTracking()
            .Where(e => e.ClassId == classId
                && (HopeSchoolClassAccess.WholeClassVisible || hopeIds.Contains(e.StudentId)))
            .ToListAsync(cancellationToken);
        var records = await context.AttendanceRecords.AsNoTracking()
            .Where(r => r.SessionId == session.Id)
            .Select(r => new { r.StudentId, r.Status, r.Note })
            .ToListAsync(cancellationToken);
        var recordByStudent = records.ToDictionary(r => r.StudentId);
        var rosterIds = enrollments.Select(e => e.StudentId).ToHashSet();

        // Expected at this lesson: held → enrolled at its start (or already recorded);
        // upcoming → currently enrolled. Same rule as the report.
        var expectedIds = enrollments
            .GroupBy(e => e.StudentId)
            .Where(g => held
                ? recordByStudent.ContainsKey(g.Key) || g.Any(e => AttendanceRoster.Includes(e, startsAt))
                : g.Any(e => e.Status == EnrollmentStatus.Active))
            .Select(g => g.Key)
            .ToHashSet();
        foreach (var record in records.Where(r => rosterIds.Contains(r.StudentId)))
            expectedIds.Add(record.StudentId);
        var activeIds = enrollments.Where(e => e.Status == EnrollmentStatus.Active).Select(e => e.StudentId).ToHashSet();

        var studentIdsArray = expectedIds.Union(activeIds).ToArray();
        var users = await context.Users.AsNoTracking()
            .Where(u => studentIdsArray.Contains(u.Id))
            .Select(u => new { u.Id, u.FullName, u.Email })
            .ToDictionaryAsync(u => u.Id, cancellationToken);
        var hopeSet = (await hopeIds.Where(id => studentIdsArray.Contains(id)).ToListAsync(cancellationToken)).ToHashSet();

        // A cancelled lesson has no roll call: return no rows instead of "Upcoming".
        var cancelled = session.Status == SessionStatus.Cancelled;
        var attendance = expectedIds
            .Where(id => !cancelled && users.ContainsKey(id))
            .Select(id =>
            {
                recordByStudent.TryGetValue(id, out var record);
                var status = !held ? "Upcoming" : record is null ? "NotRecorded" : record.Status.ToString();
                return new HopeSessionAttendanceRowDto(
                    id, users[id].FullName, users[id].Email, hopeSet.Contains(id), status, held ? record?.Note : null);
            })
            .OrderBy(r => r.FullName).ThenBy(r => r.StudentId)
            .ToList();

        var assignments = await LoadAssignmentsAsync(
            classId, session.Id, activeIds, enrollments, users.ToDictionary(u => u.Key, u => u.Value.FullName),
            hopeSet, now, cancellationToken);
        var materials = await LoadMaterialsAsync(classId, session.Id, cancellationToken);

        return new HopeSessionDetailDto(
            session.Id, classId, number, session.SessionDate, session.StartTime, session.EndTime, session.Title,
            HopeSessionStatus.Of(session.Status, session.SessionDate, session.StartTime, session.EndTime, utcNow),
            session.MentorName, session.Notes, session.RecordingLink,
            roomOpen ? session.MeetingLink : null,
            !string.IsNullOrWhiteSpace(session.MeetingLink),
            attendance, assignments, materials);
    }

    private async Task<IReadOnlyList<HopeSessionAssignmentDto>> LoadAssignmentsAsync(
        long classId, long sessionId, HashSet<long> activeIds, List<Enrollment> enrollments,
        Dictionary<long, string> names, HashSet<long> hopeSet, DateTimeOffset now, CancellationToken cancellationToken)
    {
        var assignments = await context.Assignments.AsNoTracking()
            .Where(a => a.ClassId == classId && a.SessionId == sessionId && a.Status != AssignmentStatus.Draft)
            .OrderBy(a => a.Deadline).ThenBy(a => a.Id)
            .Take(MaxRows)
            .Select(a => new
            {
                a.Id, a.Title, a.Deadline, a.MaxScore, a.ShowScoreImmediately, a.ShowFeedbackImmediately,
                IsExercise = a.Exercise != null,
            })
            .ToListAsync(cancellationToken);
        if (assignments.Count == 0) return [];

        var assignmentIds = assignments.Select(a => a.Id).ToArray();
        var studentIds = activeIds.ToArray();
        var submissions = await context.Submissions.AsNoTracking()
            .Where(s => assignmentIds.Contains(s.AssignmentId) && studentIds.Contains(s.StudentId))
            .Select(s => new
            {
                s.AssignmentId, s.StudentId, s.AttemptNumber, s.Status, s.SubmittedAt,
                Grade = s.Grades.Where(g => g.IsCurrent).Select(g => new { g.Score, g.Feedback }).FirstOrDefault(),
            })
            .ToListAsync(cancellationToken);
        var joinedByStudent = enrollments
            .Where(e => activeIds.Contains(e.StudentId))
            .GroupBy(e => e.StudentId)
            .ToDictionary(g => g.Key, g => g.Min(e => e.EnrolledAt));

        var result = new List<HopeSessionAssignmentDto>();
        foreach (var a in assignments)
        {
            var rows = new List<HopeAssignmentResultDto>();
            foreach (var studentId in studentIds)
            {
                // Latest attempt that counts as submitted; otherwise the latest attempt at all.
                var attempts = submissions
                    .Where(s => s.AssignmentId == a.Id && s.StudentId == studentId)
                    .OrderByDescending(s => s.AttemptNumber).ToList();
                var latest = attempts.FirstOrDefault(s =>
                        HopeSchoolProgramReportBuilder.CountedSubmissionStatuses.Contains(s.Status))
                    ?? attempts.FirstOrDefault();
                var counted = latest is not null
                    && HopeSchoolProgramReportBuilder.CountedSubmissionStatuses.Contains(latest.Status);

                // Closed before the student joined: not theirs (same rule as the report).
                if (!counted && joinedByStudent.TryGetValue(studentId, out var joined) && a.Deadline < joined)
                    continue;

                var returned = latest?.Status == SubmissionStatus.Returned;
                var grade = counted ? latest!.Grade : null;
                rows.Add(new HopeAssignmentResultDto(
                    studentId,
                    names.GetValueOrDefault(studentId, $"#{studentId}"),
                    hopeSet.Contains(studentId),
                    counted ? latest!.Status.ToString() : a.Deadline <= now ? "Missing" : "Open",
                    counted ? latest!.SubmittedAt : null,
                    grade is not null && (a.ShowScoreImmediately || returned) ? grade.Score : null,
                    grade is not null && (a.ShowFeedbackImmediately || returned) && !string.IsNullOrWhiteSpace(grade.Feedback)
                        ? grade.Feedback
                        : null));
            }

            result.Add(new HopeSessionAssignmentDto(
                a.Id, a.Title, a.IsExercise ? "Exercise" : "Submission", a.Deadline, a.MaxScore,
                rows.Count(r => r.Status is not ("Missing" or "Open")),
                rows.OrderBy(r => r.FullName).ThenBy(r => r.StudentId).ToList()));
        }
        return result;
    }

    private async Task<IReadOnlyList<HopeMaterialDto>> LoadMaterialsAsync(
        long classId, long sessionId, CancellationToken cancellationToken)
    {
        var sessionMaterials = await context.SessionMaterials.AsNoTracking()
            .Where(link => link.SessionId == sessionId && link.Material.ArchivedAt == null)
            .OrderBy(link => link.IsPostSession).ThenBy(link => link.DisplayOrder).ThenBy(link => link.MaterialId)
            .Take(MaxRows)
            .Select(link => new HopeMaterialDto(
                link.MaterialId, link.Material.Title, link.Material.FileType.ToString(), link.Material.FileSize,
                link.Material.CreatedAt, "Session", link.IsPostSession))
            .ToListAsync(cancellationToken);
        var sessionIds = sessionMaterials.Select(m => m.MaterialId).ToArray();

        var classMaterials = await context.Materials.AsNoTracking()
            .Where(m => m.ArchivedAt == null && !sessionIds.Contains(m.Id)
                && (m.ClassId == classId || m.ClassMaterials.Any(link => link.ClassId == classId)))
            .OrderBy(m => m.Title).ThenBy(m => m.Id)
            .Take(MaxRows)
            .Select(m => new HopeMaterialDto(
                m.Id, m.Title, m.FileType.ToString(), m.FileSize, m.CreatedAt, "Class", false))
            .ToListAsync(cancellationToken);

        return [.. sessionMaterials, .. classMaterials];
    }
}
