using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Classes.Common;
using Helix.Application.Features.Classes.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Classes.Commands.GenerateSessions;

public class GenerateSessionsCommandHandler(IApplicationDbContext context, IDateTimeService clock, IAuditScope? auditScope = null)
    : IRequestHandler<GenerateSessionsCommand, IReadOnlyList<SessionSummaryDto>>
{
    public async Task<IReadOnlyList<SessionSummaryDto>> Handle(GenerateSessionsCommand request, CancellationToken cancellationToken)
    {
        IReadOnlyList<SessionSummaryDto> result = [];
        await context.ExecuteClassScheduleAsync(request.ClassId, async token =>
        {
            var item = await context.Classes.Include(c => c.Course).ThenInclude(c => c.Program)
                .Include(c => c.Mentor).Include(c => c.Sessions).ThenInclude(s => s.AttendanceRecords)
                .FirstOrDefaultAsync(c => c.Id == request.ClassId, token)
                ?? throw new NotFoundException(nameof(Class), request.ClassId);
            ClassSessionPlan.RequireAvailable(item, clock.UtcNow);
            ClassSessionPlan.RequireVersion(item, request.ExpectedClassUpdatedAt);
            if (item.Sessions.Any(s => s.Status != SessionStatus.Cancelled))
                throw new ConflictException("A timetable already exists. Use Rebuild before teaching starts, or manage individual sessions.");
            await Sessions.Timetable.TimetableSlotPolicy.RequireAsync(context, item.ScheduleSlots, token);
            var sessions = ClassSessionPlan.Build(item, request.MeetingLink, request.Notes);
            RequireMatchingLegacyInput(request, item);
            ClassSessionPlan.RequireFuture(sessions, clock.UtcNow);
            var candidate = MentorScheduleConflictChecker.ReservationCandidate(item, item.Course.Status, item.Course.Program.Status);
            candidate.Sessions = sessions;
            await MentorScheduleConflictChecker.EnsureAsync(context, candidate, item.MentorId!.Value, token);
            var existing = await context.Sessions.AsNoTracking().Where(s => s.Status != SessionStatus.Cancelled
                    && s.SessionDate >= item.StartDate && s.SessionDate <= item.EndDate
                    && (s.ClassId == item.Id || s.MentorId == item.MentorId)).ToListAsync(token);
            if (sessions.Any(s => existing.Any(e => e.SessionDate == s.SessionDate
                    && s.StartTime < e.EndTime && s.EndTime > e.StartTime)))
                throw new ConflictException("The saved schedule overlaps existing sessions. Use Rebuild before teaching starts, or manage individual sessions.");

            ClassSessionPlan.AdvanceVersion(item, clock.UtcNow);
            context.Sessions.AddRange(sessions);
            auditScope?.Enrich(item.Id.ToString(), $"Generated {sessions.Count} sessions.");
            await context.SaveChangesAsync(token);
            result = sessions.Select(s => new SessionSummaryDto(s.Id, s.ClassId, s.SessionDate, s.StartTime,
                s.EndTime, s.Status, s.MeetingLink, s.RecordingLink, s.Notes)).ToList();
        }, cancellationToken);
        return result;
    }

    // Old callers may still submit schedule fields, but can never override the saved source of truth.
    private static void RequireMatchingLegacyInput(GenerateSessionsCommand request, Class item)
    {
        bool differs = request.StartDate.HasValue && request.StartDate != item.StartDate
            || request.EndDate.HasValue && request.EndDate != item.EndDate;
        List<ClassScheduleSlot>? submitted = null;
        if (request.Slots is { Count: > 0 })
            submitted = request.Slots.Select(s => new ClassScheduleSlot(s.DayOfWeek, s.StartTime, s.EndTime)).ToList();
        else if (request.DaysOfWeek != null || request.StartTime != null || request.EndTime != null)
        {
            if (request.DaysOfWeek is not { Count: > 0 } || request.StartTime == null || request.EndTime == null)
                differs = true;
            else submitted = request.DaysOfWeek.Distinct().Select(day => new ClassScheduleSlot(day,
                request.StartTime.Value, request.EndTime.Value)).ToList();
        }
        if (submitted != null)
        {
            var saved = item.ScheduleSlots!.Select(s => (s.DayOfWeek, s.StartTime, s.EndTime)).OrderBy(s => s).ToList();
            differs |= !submitted.Select(s => (s.DayOfWeek, s.StartTime, s.EndTime)).OrderBy(s => s).SequenceEqual(saved);
        }
        if (differs)
            throw new ConflictException("Generation must use the saved delivery period and weekly schedule. Save changes in Settings, then review the plan again.");
    }
}
