using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Classes.Common;

/// <summary>
/// The rules and the plan behind "generate the full timetable", shared by GenerateSessionsCommandHandler and the
/// class assistant. The caller owns the lock/transaction and the final SaveChanges.
/// </summary>
internal static class ClassSessionGenerationCore
{
    /// <summary>
    /// <paramref name="item"/> is the tracked class: it receives the new version and its Id is the sessions' ClassId.
    /// <paramref name="course"/> (with Program) and <paramref name="mentor"/> may be no-tracking reads. Every policy runs
    /// on an untracked copy of the class that carries them, so they are never attached to the tracked graph.
    /// The sessions are added to the context; the caller saves. <paramref name="afterPlanBuilt"/> runs right after the plan is
    /// built and before the "already started" check, so a caller's own input checks keep their place in the error order.
    /// </summary>
    public static async Task<IReadOnlyList<Session>> GenerateAsync(IApplicationDbContext context, IDateTimeService clock,
        Class item, Course course, User mentor, string? meetingLink, string? notes, CancellationToken ct,
        Action? afterPlanBuilt = null)
    {
        var view = new Class
        {
            Id = item.Id,
            CourseId = item.CourseId,
            Name = item.Name,
            MentorId = item.MentorId,
            Capacity = item.Capacity,
            Status = item.Status,
            StartDate = item.StartDate,
            EndDate = item.EndDate,
            SchedulePattern = item.SchedulePattern,
            ScheduleSlots = item.ScheduleSlots,
            UpdatedAt = item.UpdatedAt,
            Sessions = item.Sessions.ToList(),
            Course = course,
            Mentor = mentor
        };

        ClassSessionPlan.RequireAvailable(view, clock.UtcNow);
        await Sessions.Timetable.TimetableSlotPolicy.RequireAsync(context, view.ScheduleSlots, ct);
        var sessions = ClassSessionPlan.Build(view, meetingLink, notes);
        afterPlanBuilt?.Invoke();
        ClassSessionPlan.RequireFuture(sessions, clock.UtcNow);
        var candidate = MentorScheduleConflictChecker.ReservationCandidate(view, course.Status, course.Program.Status);
        candidate.Sessions = sessions;
        await MentorScheduleConflictChecker.EnsureAsync(context, candidate, view.MentorId!.Value, ct);
        var existing = await context.Sessions.AsNoTracking().Where(s => s.Status != SessionStatus.Cancelled
                && s.SessionDate >= view.StartDate && s.SessionDate <= view.EndDate
                && (s.ClassId == view.Id || s.MentorId == view.MentorId)).ToListAsync(ct);
        if (sessions.Any(s => existing.Any(e => e.SessionDate == s.SessionDate
                && s.StartTime < e.EndTime && s.EndTime > e.StartTime)))
            throw new ConflictException("The saved schedule overlaps existing sessions. Use Rebuild before teaching starts, or manage individual sessions.");

        ClassSessionPlan.AdvanceVersion(item, clock.UtcNow);
        context.Sessions.AddRange(sessions);
        return sessions;
    }
}
