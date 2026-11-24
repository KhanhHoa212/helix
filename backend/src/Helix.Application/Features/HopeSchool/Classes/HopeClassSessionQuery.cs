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

        var enrollments = await context.Enrollments.AsNoTracking()
            .Where(e => e.ClassId == classId)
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

        // A cancelled lesson has no roll call: return no rows instead of "Upcoming".
        var cancelled = session.Status == SessionStatus.Cancelled;
        var attendance = expectedIds
            .Where(id => !cancelled && users.ContainsKey(id))
            .Select(id =>
            {
                recordByStudent.TryGetValue(id, out var record);
                var status = !held ? "Upcoming" : record is null ? "NotRecorded" : record.Status.ToString();
                return new HopeSessionAttendanceRowDto(
                    id, users[id].FullName, users[id].Email, status, held ? record?.Note : null);
            })
            .OrderBy(r => r.FullName).ThenBy(r => r.StudentId)
            .ToList();

        var assignments = await LoadAssignmentsAsync(
            classId, session.Id, activeIds, enrollments, users.ToDictionary(u => u.Key, u => u.Value.FullName),
            now, cancellationToken);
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
        Dictionary<long, string> names, DateTimeOffset now, CancellationToken cancellationToken)
    {
        var rows = await HopeAssignmentLoader.LoadAsync(
            context, classId, sessionId, activeIds, enrollments, names, now, MaxRows, cancellationToken);
        return rows
            .Select(r => new HopeSessionAssignmentDto(
                r.AssignmentId, r.Title, r.Kind, r.Deadline, r.MaxScore, r.SubmittedCount, r.Results))
            .ToList();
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
