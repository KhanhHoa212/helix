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

namespace Helix.Application.Features.Classes.Queries.GetClassSchedulePreview;

public class GetClassSchedulePreviewQueryHandler(IApplicationDbContext context, IDateTimeService clock,
    ICurrentUserService currentUser) : IRequestHandler<GetClassSchedulePreviewQuery, ClassSchedulePreviewDto>
{
    public async Task<ClassSchedulePreviewDto> Handle(GetClassSchedulePreviewQuery request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(context, currentUser, cancellationToken);
        if (actor.Role is not (UserRole.Coordinator or UserRole.Admin))
            throw new ForbiddenAccessException("Only coordinators and admins may review a bulk schedule plan.");
        var item = await context.Classes.AsNoTracking().Include(c => c.Course).ThenInclude(c => c.Program)
            .Include(c => c.Mentor).Include(c => c.Sessions).ThenInclude(s => s.AttendanceRecords)
            .FirstOrDefaultAsync(c => c.Id == request.ClassId, cancellationToken)
            ?? throw new NotFoundException(nameof(Class), request.ClassId);
        var content = await ClassSessionPlan.LinkedContentAsync(context, item.Id, cancellationToken);
        var sessions = new List<Session>();
        string? blocked = null;
        var hasChanges = true;
        var preservesIds = false;
        try
        {
            ClassSessionPlan.RequireAvailable(item, clock.UtcNow);
            var candidate = ClassSessionPlan.Candidate(item, request.Schedule);
            await Sessions.Timetable.TimetableSlotPolicy.RequireAsync(context, candidate.ScheduleSlots, cancellationToken);
            sessions = ClassSessionPlan.Build(candidate, request.MeetingLink, request.Notes);
            ClassSessionPlan.RequireFuture(sessions, clock.UtcNow);
            await ClassSessionPlan.RequireReplaceableAsync(context, item, cancellationToken);
            var upcoming = item.Sessions.Where(s => s.Status == SessionStatus.Upcoming).ToList();
            await ClassSessionPlan.RequireNoConflictsAsync(context, candidate, sessions, upcoming.Select(s => s.Id).ToList(), cancellationToken);
            preservesIds = ClassSessionPlan.SameTimetable(upcoming, sessions);
            hasChanges = !preservesIds
                || item.StartDate != candidate.StartDate || item.EndDate != candidate.EndDate
                || ScheduleFormatter.FormatSchedulePattern(item.ScheduleSlots) != ScheduleFormatter.FormatSchedulePattern(candidate.ScheduleSlots);
        }
        catch (ConflictException error) { blocked = error.Message; }
        return new(item.UpdatedAt, preservesIds ? 0 : item.Sessions.Count(s => s.Status == SessionStatus.Upcoming), sessions.Count,
            content.Materials, content.Assignments, blocked == null && hasChanges, blocked,
            sessions.Take(4).Select(s => new SessionSummaryDto(s.Id, s.ClassId, s.SessionDate, s.StartTime,
                s.EndTime, s.Status, s.MeetingLink, s.RecordingLink, s.Notes)).ToList(), ClassSessionPlan.SessionsVersion(item.Sessions),
            hasChanges, item.Sessions.Count(s => s.Status == SessionStatus.Cancelled), preservesIds);
    }
}
