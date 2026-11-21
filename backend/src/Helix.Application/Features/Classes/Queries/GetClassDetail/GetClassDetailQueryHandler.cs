using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Sessions;
using Helix.Application.Features.Classes.DTOs;
using Helix.Application.Features.Classes.Common;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Classes.Queries.GetClassDetail;

public class GetClassDetailQueryHandler : IRequestHandler<GetClassDetailQuery, ClassDetailDto>
{
    private readonly IApplicationDbContext _context;
    private readonly IDateTimeService _clock;
    private readonly ICurrentUserService _currentUser;

    public GetClassDetailQueryHandler(IApplicationDbContext context, IDateTimeService clock, ICurrentUserService currentUser)
    {
        _context = context;
        _clock = clock;
        _currentUser = currentUser;
    }

    public async Task<ClassDetailDto> Handle(GetClassDetailQuery request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);
        var localNow = SessionJoinWindow.LocalNow(_clock.UtcNow);
        var today = DateOnly.FromDateTime(localNow);
        var time = TimeOnly.FromDateTime(localNow);
        var targetClass = await ClassReadScope.Apply(_context.Classes.AsNoTracking(), actor)
            .Where(c => c.Id == request.Id)
            .Select(c => new
            {
                c.Id,
                c.CourseId,
                CourseName = c.Course.Name,
                c.Course.ProgramId,
                ProgramName = c.Course.Program.Name,
                ProgramStatus = c.Course.Program.Status,
                ProgramStartDate = c.Course.Program.StartDate,
                ProgramEndDate = c.Course.Program.EndDate,
                CourseStatus = c.Course.Status,
                SessionStarted = c.Sessions.Any(s => s.Status == SessionStatus.Done
                    || (s.Status != SessionStatus.Cancelled
                        && (s.SessionDate < today || (s.SessionDate == today && s.StartTime <= time)))),
                HasAttendance = c.Sessions.Any(s => s.AttendanceRecords.Any()),
                MentorActive = c.Mentor != null && c.Mentor.Role == UserRole.Mentor && c.Mentor.Status == UserStatus.Active,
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
                c.CreatedAt,
                c.UpdatedAt,
                UpcomingSessions = c.Sessions
                    .Where(s => actor.Role != UserRole.Mentor || s.MentorId == actor.Id)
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
                        s.Notes,
                        s.Title,
                        s.MentorId,
                        s.Mentor != null ? s.Mentor.FullName : null))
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

        var hasDeliveryStarted = AcademicDeliveryPolicy.HasDeliveryStarted(
            targetClass.Status, targetClass.SessionStarted, targetClass.HasAttendance);
        var canManageClass = actor.Role is UserRole.Admin or UserRole.Coordinator;
        var canConfigureDelivery = canManageClass && !hasDeliveryStarted && targetClass.Status == ClassStatus.Upcoming
            && targetClass.CourseStatus == CourseStatus.Active
            && targetClass.ProgramStatus != ProgramStatus.Completed && targetClass.ProgramStatus != ProgramStatus.Archived;
        // Mentor reassignment stays open while the class runs (Upcoming sessions move to the new mentor).
        var canReassignMentor = canManageClass
            && targetClass.Status is ClassStatus.Upcoming or ClassStatus.InProgress
            && targetClass.CourseStatus == CourseStatus.Active
            && targetClass.ProgramStatus != ProgramStatus.Completed && targetClass.ProgramStatus != ProgramStatus.Archived;
        var canGenerateSessions = canConfigureDelivery && targetClass.MentorActive
            && AcademicPeriodPolicy.IsWithinProgram(targetClass.StartDate, targetClass.EndDate,
                targetClass.ProgramStartDate, targetClass.ProgramEndDate) && scheduleSlots?.Count > 0;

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
            actor.Role == UserRole.Student
                ? targetClass.UpcomingSessions.Select(s => s with
                {
                    MeetingLink = SessionJoinWindow.CanJoin(s.SessionDate, s.StartTime, _clock.UtcNow) ? s.MeetingLink : null,
                    RecordingLink = null,
                    Notes = null
                }).ToList()
                : targetClass.UpcomingSessions,
            scheduleSlots,
            // Permanent deletion is an Admin-only exception (unused records); Coordinators archive.
            actor.Role == UserRole.Admin && await AcademicDeletionPolicy.DeletableClasses(_context)
                .AsNoTracking().AnyAsync(c => c.Id == request.Id, cancellationToken),
            targetClass.ProgramStatus,
            targetClass.CourseStatus,
            hasDeliveryStarted,
            canConfigureDelivery && targetClass.MentorActive && targetClass.NonCancelledSessionsCount > 0,
            canReassignMentor,
            canGenerateSessions && targetClass.NonCancelledSessionsCount == 0,
            targetClass.ProgramStartDate,
            targetClass.ProgramEndDate,
            targetClass.MentorActive,
            AcademicPeriodPolicy.Progress(targetClass.StartDate, targetClass.EndDate, _clock.UtcNow),
            AcademicPeriodPolicy.IsWithinProgram(targetClass.StartDate, targetClass.EndDate, targetClass.ProgramStartDate, targetClass.ProgramEndDate));
    }
}
