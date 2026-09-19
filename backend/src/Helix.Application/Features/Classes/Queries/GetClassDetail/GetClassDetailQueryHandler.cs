using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Classes.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Classes.Queries.GetClassDetail;

public class GetClassDetailQueryHandler : IRequestHandler<GetClassDetailQuery, ClassDetailDto>
{
    private readonly IApplicationDbContext _context;

    public GetClassDetailQueryHandler(IApplicationDbContext context)
    {
        _context = context;
    }

    public async Task<ClassDetailDto> Handle(GetClassDetailQuery request, CancellationToken cancellationToken)
    {
        var targetClass = await _context.Classes
            .AsNoTracking()
            .Include(c => c.Course)
                .ThenInclude(co => co.Program)
            .Include(c => c.Mentor)
            .Include(c => c.Enrollments)
            .Include(c => c.Sessions)
            .FirstOrDefaultAsync(c => c.Id == request.Id, cancellationToken);

        if (targetClass == null)
        {
            throw new NotFoundException(nameof(Class), request.Id);
        }

        var activeEnrollmentsCount = targetClass.Enrollments
            .Count(e => e.Status == EnrollmentStatus.Active);

        var sessionsCount = targetClass.Sessions.Count;
        var upcomingSessionsCount = targetClass.Sessions
            .Count(s => s.Status == SessionStatus.Upcoming);
        var completedSessionsCount = targetClass.Sessions
            .Count(s => s.Status == SessionStatus.Done);

        var upcomingSessions = targetClass.Sessions
            .Where(s => s.Status == SessionStatus.Upcoming)
            .OrderBy(s => s.SessionDate)
            .ThenBy(s => s.StartTime)
            .Take(3)
            .Select(s => new SessionSummaryDto(
                s.Id,
                s.ClassId,
                s.SessionDate,
                s.StartTime,
                s.EndTime,
                s.Status,
                s.MeetingLink,
                s.RecordingLink,
                s.Notes))
            .ToList();

        var scheduleSlots = targetClass.ScheduleSlots?
            .Select(s => new ClassScheduleSlotDto(s.DayOfWeek, s.StartTime, s.EndTime))
            .ToList();

        return new ClassDetailDto(
            targetClass.Id,
            targetClass.CourseId,
            targetClass.Course?.Name ?? string.Empty,
            targetClass.Course?.ProgramId ?? 0,
            targetClass.Course?.Program?.Name ?? string.Empty,
            targetClass.Name,
            targetClass.Capacity,
            targetClass.Status,
            targetClass.Mentor == null
                ? null
                : new MentorSummaryDto(
                    targetClass.Mentor.Id,
                    targetClass.Mentor.FullName,
                    targetClass.Mentor.Email,
                    targetClass.Mentor.Phone,
                    targetClass.Mentor.AvatarUrl),
            targetClass.StartDate,
            targetClass.EndDate,
            targetClass.SchedulePattern,
            activeEnrollmentsCount,
            sessionsCount,
            upcomingSessionsCount,
            completedSessionsCount,
            targetClass.CreatedAt,
            targetClass.UpdatedAt,
            upcomingSessions,
            scheduleSlots);
    }
}
