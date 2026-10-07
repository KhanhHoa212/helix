using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Classes.Common;
using Helix.Application.Features.Classes.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Classes.Commands.RebuildSessions;

public class RebuildSessionsCommandHandler
    : IRequestHandler<RebuildSessionsCommand, RebuildSessionsResult>
{
    private readonly IApplicationDbContext _context;
    private readonly IDateTimeService _clock;

    public RebuildSessionsCommandHandler(IApplicationDbContext context, IDateTimeService clock)
    {
        _context = context;
        _clock = clock;
    }

    public async Task<RebuildSessionsResult> Handle(
        RebuildSessionsCommand request,
        CancellationToken cancellationToken)
    {
        var targetClass = await _context.Classes
            .Include(c => c.Course).ThenInclude(c => c.Program)
            .Include(c => c.Mentor)
            .Include(c => c.Sessions).ThenInclude(s => s.AttendanceRecords)
            .FirstOrDefaultAsync(classEntity => classEntity.Id == request.ClassId, cancellationToken);

        if (targetClass is null)
        {
            throw new NotFoundException(nameof(Class), request.ClassId);
        }

        if (targetClass.UpdatedAt != request.ExpectedClassUpdatedAt)
        {
            throw new ConflictException(
                "The class setup changed after this page was loaded. Refresh and review the schedule before rebuilding sessions.");
        }

        if (targetClass.Status != ClassStatus.Upcoming)
        {
            throw new ConflictException(
                "Only an upcoming class can rebuild its full session schedule.");
        }

        if (!targetClass.MentorId.HasValue)
        {
            throw new ConflictException(
                "Assign a mentor before rebuilding sessions.");
        }

        if (!targetClass.StartDate.HasValue || !targetClass.EndDate.HasValue)
        {
            throw new ConflictException(
                "Set the class delivery period before rebuilding sessions.");
        }

        if (targetClass.ScheduleSlots is not { Count: > 0 })
        {
            throw new ConflictException(
                "Configure a structured weekly schedule before rebuilding sessions.");
        }

        try
        {
            ScheduleFormatter.ValidateSlots(targetClass.ScheduleSlots);
        }
        catch (ArgumentException exception)
        {
            throw new ConflictException(exception.Message);
        }

        if (targetClass.Sessions.Any(session => session.Status == SessionStatus.Done))
        {
            throw new ConflictException(
                "The full schedule cannot be rebuilt after a session has been completed. Reschedule future sessions individually instead.");
        }

        var sessionIds = targetClass.Sessions.Select(session => session.Id).ToList();
        var hasAttendanceHistory = sessionIds.Count > 0
            && await _context.AttendanceRecords
                .AsNoTracking()
                .AnyAsync(record => sessionIds.Contains(record.SessionId), cancellationToken);

        if (hasAttendanceHistory)
        {
            throw new ConflictException(
                "The full schedule cannot be rebuilt because attendance history already exists.");
        }

        AcademicDeliveryPolicy.RequireOpenCourse(targetClass.Course.Status, targetClass.Course.Program.Status);
        AcademicDeliveryPolicy.RequireBeforeDelivery(targetClass, _clock.UtcNow);

        if (targetClass.Mentor is not { Role: UserRole.Mentor, Status: UserStatus.Active })
            throw new ConflictException("The class mentor is no longer active. Assign an active mentor before generating sessions.");

        var upcomingSessions = targetClass.Sessions
            .Where(session => session.Status == SessionStatus.Upcoming)
            .ToList();
        var replacedSessionIds = upcomingSessions.Select(session => session.Id).ToList();
        var newSessions = BuildSessions(targetClass, request.MeetingLink, request.Notes);
        var candidate = MentorScheduleConflictChecker.ReservationCandidate(targetClass, targetClass.Course.Status, targetClass.Course.Program.Status);
        candidate.Sessions = newSessions;
        await MentorScheduleConflictChecker.EnsureAsync(_context, candidate, targetClass.MentorId.Value, cancellationToken);

        var conflicts = await _context.Sessions
            .AsNoTracking()
            .Where(session =>
                session.SessionDate >= targetClass.StartDate.Value
                && session.SessionDate <= targetClass.EndDate.Value
                && session.Status != SessionStatus.Cancelled
                && !replacedSessionIds.Contains(session.Id)
                && (session.ClassId == targetClass.Id || session.MentorId == targetClass.MentorId.Value))
            .ToListAsync(cancellationToken);

        foreach (var session in newSessions)
        {
            var conflict = conflicts.FirstOrDefault(existing =>
                existing.SessionDate == session.SessionDate
                && session.StartTime < existing.EndTime
                && session.EndTime > existing.StartTime);

            if (conflict is not null)
            {
                throw new ConflictException(
                    $"Session on {session.SessionDate:dd/MM/yyyy} ({session.StartTime:HH\\:mm} - {session.EndTime:HH\\:mm}) overlaps another class or mentor session.");
            }
        }

        foreach (var session in upcomingSessions)
        {
            session.Status = SessionStatus.Cancelled;
        }

        try
        {
            await _context.ExecuteInTransactionAsync(async transactionCancellationToken =>
            {
                // Persist cancellation first so the database overlap trigger no longer
                // sees the sessions being replaced when the new set is inserted.
                await _context.SaveChangesAsync(transactionCancellationToken);

                _context.Sessions.AddRange(newSessions);
                await _context.SaveChangesAsync(transactionCancellationToken);
            }, cancellationToken);
        }
        catch (DbUpdateConcurrencyException exception)
        {
            throw new ConflictException(
                "A session changed while the schedule was being rebuilt. Refresh and try again.",
                exception);
        }

        return new RebuildSessionsResult(upcomingSessions.Count, newSessions.Count);
    }

    private static List<Session> BuildSessions(
        Class targetClass,
        string? meetingLink,
        string? notes)
    {
        var sessions = new List<Session>();
        var currentDate = targetClass.StartDate!.Value;

        while (currentDate <= targetClass.EndDate!.Value)
        {
            foreach (var slot in targetClass.ScheduleSlots!
                         .Where(slot => slot.DayOfWeek == currentDate.DayOfWeek)
                         .OrderBy(slot => slot.StartTime))
            {
                sessions.Add(new Session
                {
                    ClassId = targetClass.Id,
                    MentorId = targetClass.MentorId!.Value,
                    SessionDate = currentDate,
                    StartTime = slot.StartTime,
                    EndTime = slot.EndTime,
                    Status = SessionStatus.Upcoming,
                    MeetingLink = string.IsNullOrWhiteSpace(meetingLink) ? null : meetingLink.Trim(),
                    Notes = string.IsNullOrWhiteSpace(notes) ? null : notes.Trim()
                });
            }

            currentDate = currentDate.AddDays(1);
        }

        if (sessions.Count == 0)
        {
            throw new ConflictException(
                "The saved weekly schedule does not create any sessions within the class delivery period.");
        }

        return sessions;
    }
}
