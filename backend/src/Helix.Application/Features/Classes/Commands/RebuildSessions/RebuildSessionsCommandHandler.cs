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

namespace Helix.Application.Features.Classes.Commands.RebuildSessions;

public class RebuildSessionsCommandHandler(IApplicationDbContext context, IDateTimeService clock, IAuditScope? auditScope = null)
    : IRequestHandler<RebuildSessionsCommand, RebuildSessionsResult>
{
    public async Task<RebuildSessionsResult> Handle(RebuildSessionsCommand request, CancellationToken cancellationToken)
    {
        RebuildSessionsResult result = new(0, 0);
        try
        {
            await context.ExecuteClassScheduleAsync(request.ClassId, async token =>
            {
                var item = await context.Classes.Include(c => c.Course).ThenInclude(c => c.Program)
                    .Include(c => c.Mentor).Include(c => c.Sessions).ThenInclude(s => s.AttendanceRecords)
                    .FirstOrDefaultAsync(c => c.Id == request.ClassId, token)
                    ?? throw new NotFoundException(nameof(Class), request.ClassId);
                ClassSessionPlan.RequireAvailable(item, clock.UtcNow);
                ClassSessionPlan.RequireVersion(item, request.ExpectedClassUpdatedAt);
                if (request.ExpectedSessionsVersion != ClassSessionPlan.SessionsVersion(item.Sessions))
                    throw new ConflictException("Sessions changed after the preview. Review the current plan before rebuilding.");
                await ClassSessionPlan.RequireReplaceableAsync(context, item, token);
                var upcoming = item.Sessions.Where(s => s.Status == SessionStatus.Upcoming).ToList();
                var replacedIds = upcoming.Select(s => s.Id).ToList();
                var candidate = ClassSessionPlan.Candidate(item, request.Schedule);
                await Sessions.Timetable.TimetableSlotPolicy.RequireAsync(context, candidate.ScheduleSlots, token);
                var sessions = ClassSessionPlan.Build(candidate, request.MeetingLink, request.Notes);
                ClassSessionPlan.RequireFuture(sessions, clock.UtcNow);
                await ClassSessionPlan.RequireNoConflictsAsync(context, candidate, sessions, replacedIds, token);
                var sameTimetable = ClassSessionPlan.SameTimetable(upcoming, sessions);
                var sameConfiguration = item.StartDate == candidate.StartDate && item.EndDate == candidate.EndDate
                    && ScheduleFormatter.FormatSchedulePattern(item.ScheduleSlots) == ScheduleFormatter.FormatSchedulePattern(candidate.ScheduleSlots);
                if (sameTimetable && sameConfiguration) return;
                AcademicDeliveryPolicy.RequireBeforeDelivery(item, clock.UtcNow);
                var oldPeriod = $"{item.StartDate:yyyy-MM-dd}..{item.EndDate:yyyy-MM-dd}";
                item.StartDate = candidate.StartDate;
                item.EndDate = candidate.EndDate;
                item.ScheduleSlots = candidate.ScheduleSlots;
                item.SchedulePattern = ScheduleFormatter.FormatSchedulePattern(candidate.ScheduleSlots);
                auditScope?.Enrich(item.Id.ToString(), $"Timetable replaced before delivery; deleted={(!sameTimetable ? upcoming.Count : 0)}; created={(!sameTimetable ? sessions.Count : 0)}; period={oldPeriod} -> {item.StartDate:yyyy-MM-dd}..{item.EndDate:yyyy-MM-dd}; weekly={item.SchedulePattern}");
                // Explicit exception for unused setup sessions only. Cancelled history is never deleted.
                if (!sameTimetable) context.Sessions.RemoveRange(upcoming);
                ClassSessionPlan.AdvanceVersion(item, clock.UtcNow);
                // Both saves belong to ExecuteClassScheduleAsync's transaction, including its locked rechecks.
                await context.SaveChangesAsync(token);
                if (!sameTimetable)
                {
                    context.Sessions.AddRange(sessions);
                    await context.SaveChangesAsync(token);
                    result = new(upcoming.Count, sessions.Count);
                }
            }, cancellationToken);
        }
        catch (DbUpdateConcurrencyException exception)
        {
            throw new ConflictException("A class or session changed during rebuild. Refresh and review the plan before retrying.", exception);
        }
        return result;
    }
}
