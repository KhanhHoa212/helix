using Helix.Application.Common.Exceptions;
using Helix.Application.Features.Sessions;
using Helix.Domain.Entities;
using Helix.Domain.Enums;

namespace Helix.Application.Features.Classes.Common;

/// <summary>Shared lifecycle/time semantics. Session wall-clock values are Vietnam-local.</summary>
public static class AcademicDeliveryPolicy
{
    public static void RequireOpenProgram(ProgramStatus status)
    {
        if (status is ProgramStatus.Completed or ProgramStatus.Archived)
            throw new ConflictException("This program is completed or archived. New academic activity is not allowed. Duplicate its structure into an open program instead.");
    }

    public static void RequireOpenCourse(CourseStatus courseStatus, ProgramStatus programStatus)
    {
        RequireOpenProgram(programStatus);
        if (courseStatus == CourseStatus.Archived)
            throw new ConflictException("This course is archived. Restore it before changing its delivery configuration.");
    }

    public static bool HasDeliveryStarted(ClassStatus status, bool sessionStarted, bool attendanceExists) =>
        status is ClassStatus.InProgress or ClassStatus.Completed || sessionStarted || attendanceExists;

    public static bool HasDeliveryStarted(Class classEntity, DateTime utcNow)
    {
        var (today, time) = LocalTime(utcNow);
        return HasDeliveryStarted(classEntity.Status,
            classEntity.Sessions.Any(s => s.Status == SessionStatus.Done
                || s.Status != SessionStatus.Cancelled && (s.SessionDate < today
                    || s.SessionDate == today && s.StartTime <= time)),
            classEntity.Sessions.Any(s => s.AttendanceRecords.Count > 0));
    }

    public static void RequireBeforeDelivery(Class classEntity, DateTime utcNow)
    {
        if (HasDeliveryStarted(classEntity, utcNow))
            throw new ConflictException("Class delivery has already started. Rebuilding/generating a full schedule and changing the class mentor are no longer allowed. Add, reschedule, cancel, or change the mentor of individual upcoming sessions instead.");
    }

    public static void RequireFutureSession(DateOnly sessionDate, TimeOnly startTime, DateTime utcNow)
    {
        var (today, time) = LocalTime(utcNow);
        if (sessionDate < today || sessionDate == today && startTime <= time)
            throw new ConflictException("Only future sessions that have not started can be scheduled, rescheduled or cancelled.");
    }

    public static void RequireUnstartedSession(Session session, bool hasAttendance, DateTime utcNow)
    {
        RequireFutureSession(session.SessionDate, session.StartTime, utcNow);
        if (hasAttendance || !string.IsNullOrWhiteSpace(session.RecordingLink))
            throw new ConflictException("This session already has attendance or a recording. Preserve its teaching history; ordinary schedule changes are not allowed.");
    }

    public static bool HasReservationConfiguration(Class classEntity) =>
        classEntity.Course.Program.Status == ProgramStatus.Active
        && classEntity.Course.Status == CourseStatus.Active
        && classEntity.Status is ClassStatus.Upcoming or ClassStatus.InProgress
        && classEntity.StartDate.HasValue && classEntity.EndDate.HasValue
        && classEntity.ScheduleSlots is { Count: > 0 };

    public static (DateOnly Date, TimeOnly Time) LocalTime(DateTime utcNow)
    {
        var local = SessionJoinWindow.LocalNow(utcNow);
        return (DateOnly.FromDateTime(local), TimeOnly.FromDateTime(local));
    }
}
