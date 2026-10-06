using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Classes.Common;

public static class MentorScheduleConflictChecker
{
    public static async Task EnsureReservationsAsync(IApplicationDbContext context, IEnumerable<Class> candidates, CancellationToken ct)
    {
        var reserving = candidates.Where(c => c.MentorId.HasValue && AcademicDeliveryPolicy.HasReservationConfiguration(c)).ToList();
        foreach (var candidate in reserving)
        {
            var siblings = reserving.Where(c => c.Id != candidate.Id && c.MentorId == candidate.MentorId);
            var reason = FindReason(candidate, siblings, []);
            if (reason is not null) throw new ConflictException(reason);
            await EnsureAsync(context, candidate, candidate.MentorId!.Value, ct);
        }
    }

    public static Class ReservationCandidate(Class source, CourseStatus courseStatus, ProgramStatus programStatus) => new()
    {
        Id = source.Id,
        Name = source.Name,
        Status = source.Status,
        MentorId = source.MentorId,
        StartDate = source.StartDate,
        EndDate = source.EndDate,
        ScheduleSlots = source.ScheduleSlots,
        Sessions = source.Sessions.Where(s => s.MentorId == source.MentorId).ToList(),
        Course = new Course { Status = courseStatus, Program = new Helix.Domain.Entities.Program { Status = programStatus } }
    };

    public static string? FindReason(Class target, IEnumerable<Class> otherClasses, IEnumerable<Session> otherSessions)
    {
        var sessions = otherSessions.ToList();
        var reservations = otherClasses.Where(AcademicDeliveryPolicy.HasReservationConfiguration).ToList();
        // Dated sessions always reserve time, including sessions under Draft/closed parents.
        foreach (var own in target.Sessions.Where(s => s.Status == SessionStatus.Upcoming))
        {
            if (sessions.Any(s => s.SessionDate == own.SessionDate && own.StartTime < s.EndTime && own.EndTime > s.StartTime))
                return $"Mentor has an overlapping session on {own.SessionDate:dd/MM/yyyy}.";
            var reservedClass = reservations.FirstOrDefault(c => own.SessionDate >= c.StartDate!.Value
                && own.SessionDate <= c.EndDate!.Value && c.ScheduleSlots!.Any(slot =>
                    slot.DayOfWeek == own.SessionDate.DayOfWeek && own.StartTime < slot.EndTime && own.EndTime > slot.StartTime));
            if (reservedClass is not null)
                return $"Mentor has an overlapping recurring schedule in class {reservedClass.Name}.";
        }

        if (!AcademicDeliveryPolicy.HasReservationConfiguration(target)) return null;
        foreach (var other in reservations)
            if (ScheduleFormatter.DoDateRangesOverlap(target.StartDate, target.EndDate, other.StartDate, other.EndDate)
                && ScheduleFormatter.FindSlotConflict(target.ScheduleSlots, other.ScheduleSlots) is not null)
                return $"Mentor has an overlapping recurring schedule in class {other.Name}.";

        var conflict = sessions.FirstOrDefault(s => s.SessionDate >= target.StartDate!.Value
            && s.SessionDate <= target.EndDate!.Value && target.ScheduleSlots!.Any(slot =>
                slot.DayOfWeek == s.SessionDate.DayOfWeek && slot.StartTime < s.EndTime && slot.EndTime > s.StartTime));
        return conflict is null ? null : $"Mentor has an overlapping session on {conflict.SessionDate:dd/MM/yyyy}.";
    }

    public static async Task EnsureAsync(IApplicationDbContext context, Class target, long mentorId, CancellationToken ct)
    {
        var classes = await context.Classes.AsNoTracking().Include(c => c.Course).ThenInclude(c => c.Program)
            .Where(c => c.Id != target.Id && c.MentorId == mentorId
                && (c.Status == ClassStatus.Upcoming || c.Status == ClassStatus.InProgress)
                && c.Course.Status == CourseStatus.Active && c.Course.Program.Status == ProgramStatus.Active
                && c.StartDate != null && c.EndDate != null && c.ScheduleSlots != null).ToListAsync(ct);
        var sessions = await context.Sessions.AsNoTracking()
            .Where(s => s.ClassId != target.Id && s.MentorId == mentorId && s.Status != SessionStatus.Cancelled).ToListAsync(ct);
        var reason = FindReason(target, classes, sessions);
        if (reason is not null) throw new ConflictException(reason);
    }
}
