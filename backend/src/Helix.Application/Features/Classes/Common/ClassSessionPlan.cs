using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Classes.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;
using System.Security.Cryptography;
using System.Text;

namespace Helix.Application.Features.Classes.Common;

internal static class ClassSessionPlan
{
    public static Class Candidate(Class source, ClassScheduleConfigurationDto? schedule)
    {
        var candidate = MentorScheduleConflictChecker.ReservationCandidate(source, source.Course.Status, source.Course.Program.Status);
        // The conflict-only reservation snapshot omits dates on its parent. Planning must validate
        // against the real program period, without modifying the tracked parent graph.
        candidate.Course = source.Course;
        if (schedule is not null)
        {
            candidate.StartDate = schedule.StartDate;
            candidate.EndDate = schedule.EndDate;
            candidate.ScheduleSlots = schedule.Slots.Select(s => new ClassScheduleSlot(s.DayOfWeek, s.StartTime, s.EndTime)).ToList();
        }
        return candidate;
    }

    public static bool SameTimetable(IEnumerable<Session> current, IEnumerable<Session> proposed)
    {
        static (DateOnly, TimeOnly, TimeOnly, long, string, string) Key(Session s) =>
            (s.SessionDate, s.StartTime, s.EndTime, s.MentorId, s.MeetingLink?.Trim() ?? "", s.Notes?.Trim() ?? "");
        return current.Select(Key).OrderBy(s => s).SequenceEqual(proposed.Select(Key).OrderBy(s => s));
    }

    public static async Task RequireReplaceableAsync(IApplicationDbContext db, Class item, CancellationToken token)
    {
        var ids = item.Sessions.Select(s => s.Id).ToList();
        if (await db.AttendanceRecords.AsNoTracking().AnyAsync(r => ids.Contains(r.SessionId), token))
            throw new ConflictException("The full schedule cannot be rebuilt because attendance history already exists.");
        var content = await LinkedContentAsync(db, item.Id, token);
        if (content.Materials > 0 || content.Assignments > 0)
            throw new ConflictException($"Rebuild is blocked: {content.Materials} material link(s) and {content.Assignments} assignment(s) are attached to upcoming sessions. Manage these sessions individually; no content has been moved or deleted.");
        var protectedSession = item.Sessions.OrderBy(s => s.SessionDate).ThenBy(s => s.StartTime)
            .FirstOrDefault(s => s.Status == SessionStatus.Upcoming &&
                (!string.IsNullOrWhiteSpace(s.Title) || !string.IsNullOrWhiteSpace(s.Notes)
                || !string.IsNullOrWhiteSpace(s.RecordingLink) || s.MentorId != item.MentorId));
        if (protectedSession is not null)
            throw new ConflictException($"Rebuild is blocked: session on {protectedSession.SessionDate:dd/MM/yyyy} at {protectedSession.StartTime:HH:mm} has teaching content, notes, a recording or an individual instructor. Manage it individually to preserve this work.");
    }

    public static async Task RequireNoConflictsAsync(IApplicationDbContext db, Class candidate,
        IReadOnlyList<Session> sessions, IReadOnlyCollection<long> replacedIds, CancellationToken token)
    {
        candidate.Sessions = sessions.ToList();
        await MentorScheduleConflictChecker.EnsureAsync(db, candidate, candidate.MentorId!.Value, token);
        var existing = await db.Sessions.AsNoTracking().Where(s => s.Status != SessionStatus.Cancelled
            && !replacedIds.Contains(s.Id) && s.SessionDate >= candidate.StartDate && s.SessionDate <= candidate.EndDate
            && (s.ClassId == candidate.Id || s.MentorId == candidate.MentorId)).ToListAsync(token);
        if (sessions.Any(s => existing.Any(e => e.SessionDate == s.SessionDate
                && s.StartTime < e.EndTime && s.EndTime > e.StartTime)))
            throw new ConflictException("The proposed schedule overlaps another class or mentor session.");
    }

    public static string SessionsVersion(IEnumerable<Session> sessions) => Convert.ToHexString(SHA256.HashData(
        Encoding.UTF8.GetBytes(string.Join("|", sessions.OrderBy(s => s.Id).Select(s =>
            FormattableString.Invariant($"{s.Id}:{s.UpdatedAt:O}:{s.Status}:{s.SessionDate:yyyy-MM-dd}:{s.StartTime:HH:mm:ss}:{s.EndTime:HH:mm:ss}:{s.MentorId}"))))));

    public static void RequireAvailable(Class item, DateTime utcNow)
    {
        AcademicDeliveryPolicy.RequireOpenCourse(item.Course.Status, item.Course.Program.Status);
        AcademicDeliveryPolicy.RequireBeforeDelivery(item, utcNow);
        if (item.Status != ClassStatus.Upcoming)
            throw new ConflictException("Only an upcoming class can generate or rebuild its full schedule.");
        if (item.MentorId == null)
            throw new ConflictException("Lớp học chưa có Mentor phụ trách. Assign a mentor before generating sessions.");
        if (item.Mentor is not { Role: UserRole.Mentor, Status: UserStatus.Active })
            throw new ConflictException("The class mentor is no longer active. Assign an active mentor before generating sessions.");
    }

    public static void RequireVersion(Class item, DateTimeOffset expected)
    {
        if (expected == default || item.UpdatedAt != expected)
            throw new ConflictException("The class setup changed. Refresh and review the saved schedule before continuing.");
    }

    public static List<Session> Build(Class item, string? meetingLink, string? notes)
    {
        AcademicPeriodPolicy.RequireClassPeriod(item, item.StartDate, item.EndDate);
        if (item.StartDate == null || item.EndDate == null || item.EndDate < item.StartDate)
            throw new ConflictException("Set a valid class delivery period in Settings before generating sessions.");
        if (item.ScheduleSlots is not { Count: > 0 })
            throw new ConflictException("Save a structured weekly schedule in Settings before generating sessions.");
        try
        {
            ScheduleFormatter.ValidateSlots(item.ScheduleSlots);
            if (item.ScheduleSlots.Any(s => !Enum.IsDefined(s.DayOfWeek)))
                throw new ArgumentException("The saved schedule contains an invalid weekday.");
        }
        catch (ArgumentException error) { throw new ConflictException(error.Message); }

        var sessions = new List<Session>();
        var date = item.StartDate.Value;
        while (true)
        {
            foreach (var slot in item.ScheduleSlots.Where(s => s.DayOfWeek == date.DayOfWeek).OrderBy(s => s.StartTime))
                sessions.Add(new Session { ClassId = item.Id, MentorId = item.MentorId!.Value,
                    SessionDate = date, StartTime = slot.StartTime, EndTime = slot.EndTime,
                    Status = SessionStatus.Upcoming, MeetingLink = string.IsNullOrWhiteSpace(meetingLink) ? null : meetingLink.Trim(),
                    Notes = string.IsNullOrWhiteSpace(notes) ? null : notes.Trim() });
            if (date == item.EndDate.Value) break;
            date = date.AddDays(1);
        }
        if (sessions.Count == 0)
            throw new ConflictException("The saved weekly schedule does not create any sessions within the class delivery period.");
        return sessions;
    }

    public static void RequireFuture(IReadOnlyList<Session> sessions, DateTime utcNow)
    {
        var (date, time) = AcademicDeliveryPolicy.LocalTime(utcNow);
        if (sessions.Any(s => s.SessionDate < date || s.SessionDate == date && s.StartTime <= time))
            throw new ConflictException("The saved schedule includes sessions that have already started. Review the delivery period in Settings or manage individual sessions instead.");
    }

    public static async Task<(int Materials, int Assignments)> LinkedContentAsync(IApplicationDbContext db,
        long classId, CancellationToken token)
    {
        var ids = db.Sessions.Where(s => s.ClassId == classId && s.Status == SessionStatus.Upcoming).Select(s => s.Id);
        var materials = await db.SessionMaterials.AsNoTracking().CountAsync(m => ids.Contains(m.SessionId), token);
        var assignments = await db.Assignments.AsNoTracking().CountAsync(a => a.SessionId.HasValue && ids.Contains(a.SessionId.Value), token);
        return (materials, assignments);
    }

    public static void AdvanceVersion(Class item, DateTime utcNow)
    {
        var now = new DateTimeOffset(DateTime.SpecifyKind(utcNow, DateTimeKind.Utc));
        item.UpdatedAt = now > item.UpdatedAt ? now : item.UpdatedAt.AddTicks(10);
    }
}
