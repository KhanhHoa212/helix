using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Sessions;
using Helix.Application.Features.Classes.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Classes.Queries.GetClassDetail;

public class GetClassDetailQueryHandler : IRequestHandler<GetClassDetailQuery, ClassDetailDto>
{
    private readonly IApplicationDbContext _context;
    private readonly IDateTimeService _clock;

    public GetClassDetailQueryHandler(IApplicationDbContext context, IDateTimeService clock)
    {
        _context = context;
        _clock = clock;
    }

    public async Task<ClassDetailDto> Handle(GetClassDetailQuery request, CancellationToken cancellationToken)
    {
        var localNow = SessionJoinWindow.LocalNow(_clock.UtcNow);
        var today = DateOnly.FromDateTime(localNow);
        var time = TimeOnly.FromDateTime(localNow);
        var targetClass = await _context.Classes
            .AsNoTracking()
            .Where(c => c.Id == request.Id)
            .Select(c => new
            {
                c.Id,
                c.CourseId,
                CourseName = c.Course.Name,
                c.Course.ProgramId,
                ProgramName = c.Course.Program.Name,
                c.Name,
                c.Capacity,
                c.Status,
                MentorId = c.Mentor != null ? (long?)c.Mentor.Id : null,
                MentorName = c.Mentor != null ? c.Mentor.FullName : null,
                MentorEmail = c.Mentor != null ? c.Mentor.Email : null,
                MentorPhone = c.Mentor != null ? c.Mentor.Phone : null,
                MentorAvatarUrl = c.Mentor != null ? c.Mentor.AvatarUrl : null,
                c.StartDate,
                c.EndDate,
                c.SchedulePattern,
                c.ScheduleSlots,
                ActiveEnrollmentsCount = c.Enrollments.Count(e => e.Status == EnrollmentStatus.Active),
                SessionsCount = c.Sessions.Count,
                UpcomingSessionsCount = c.Sessions.Count(s => s.Status == SessionStatus.Upcoming),
                CompletedSessionsCount = c.Sessions.Count(s => s.Status == SessionStatus.Done),
                CancelledSessionsCount = c.Sessions.Count(s => s.Status == SessionStatus.Cancelled),
                NonCancelledSessionsCount = c.Sessions.Count(s => s.Status != SessionStatus.Cancelled),
                CanDeletePermanently =
                    (c.Status == ClassStatus.Upcoming || c.Status == ClassStatus.Archived)
                    && !c.Enrollments.Any()
                    && !_context.Enrollments.Any(e => e.TransferredToClassId == c.Id)
                    && !c.Sessions.Any()
                    && !c.Assignments.Any()
                    && !c.Materials.Any(),
                c.CreatedAt,
                c.UpdatedAt,
                UpcomingSessions = c.Sessions
                    .Where(s => s.Status == SessionStatus.Upcoming
                        && (s.SessionDate > today || (s.SessionDate == today && s.StartTime >= time)))
                    .OrderBy(s => s.SessionDate)
                    .ThenBy(s => s.StartTime)
                    .ThenBy(s => s.Id)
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
                    .ToList()
            })
            .FirstOrDefaultAsync(cancellationToken);

        if (targetClass == null)
        {
            throw new NotFoundException(nameof(Class), request.Id);
        }

        var scheduleSlots = targetClass.ScheduleSlots?
            .Select(s => new ClassScheduleSlotDto(s.DayOfWeek, s.StartTime, s.EndTime))
            .ToList();

        return new ClassDetailDto(
            targetClass.Id,
            targetClass.CourseId,
            targetClass.CourseName,
            targetClass.ProgramId,
            targetClass.ProgramName,
            targetClass.Name,
            targetClass.Capacity,
            targetClass.Status,
            !targetClass.MentorId.HasValue
                ? null
                : new MentorSummaryDto(
                    targetClass.MentorId.Value,
                    targetClass.MentorName ?? string.Empty,
                    targetClass.MentorEmail ?? string.Empty,
                    targetClass.MentorPhone,
                    targetClass.MentorAvatarUrl),
            targetClass.StartDate,
            targetClass.EndDate,
            targetClass.SchedulePattern,
            targetClass.ActiveEnrollmentsCount,
            targetClass.SessionsCount,
            targetClass.UpcomingSessionsCount,
            targetClass.CompletedSessionsCount,
            targetClass.CancelledSessionsCount,
            targetClass.NonCancelledSessionsCount,
            targetClass.CreatedAt,
            targetClass.UpdatedAt,
            targetClass.UpcomingSessions,
            scheduleSlots,
            targetClass.CanDeletePermanently);
    }
}
