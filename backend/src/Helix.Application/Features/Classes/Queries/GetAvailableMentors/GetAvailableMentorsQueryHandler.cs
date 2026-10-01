using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Classes.Common;
using Helix.Application.Features.Classes.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Classes.Queries.GetAvailableMentors;

public class GetAvailableMentorsQueryHandler : IRequestHandler<GetAvailableMentorsQuery, IReadOnlyList<AvailableMentorDto>>
{
    private readonly IApplicationDbContext _context;

    public GetAvailableMentorsQueryHandler(IApplicationDbContext context)
    {
        _context = context;
    }

    public async Task<IReadOnlyList<AvailableMentorDto>> Handle(
        GetAvailableMentorsQuery request,
        CancellationToken cancellationToken)
    {
        var mentors = await _context.Users
            .AsNoTracking()
            .Where(user => user.Role == UserRole.Mentor && user.Status == UserStatus.Active)
            .OrderBy(user => user.FullName)
            .Select(user => new AvailableMentorDto(
                user.Id,
                user.FullName,
                user.Email,
                user.Phone,
                user.AvatarUrl,
                0))
            .ToListAsync(cancellationToken);

        Class? targetClass = null;
        if (request.ClassId.HasValue)
        {
            targetClass = await _context.Classes
                .AsNoTracking()
                .Include(classItem => classItem.Sessions)
                .FirstOrDefaultAsync(classItem => classItem.Id == request.ClassId.Value, cancellationToken);

            if (targetClass == null)
            {
                throw new NotFoundException(nameof(Class), request.ClassId.Value);
            }
        }

        var mentorIds = mentors.Select(mentor => mentor.Id).ToList();
        var assignedClasses = await _context.Classes
            .AsNoTracking()
            .Where(classItem => classItem.MentorId.HasValue
                && mentorIds.Contains(classItem.MentorId.Value)
                && (!request.ClassId.HasValue || classItem.Id != request.ClassId.Value)
                && classItem.Status != ClassStatus.Archived
                && classItem.Status != ClassStatus.Completed)
            .ToListAsync(cancellationToken);
        List<Session> assignedSessions = [];
        if (targetClass != null)
        {
            assignedSessions = await _context.Sessions
                .AsNoTracking()
                .Where(session => mentorIds.Contains(session.MentorId)
                    && session.Status != SessionStatus.Cancelled
                    && session.ClassId != targetClass.Id)
                .ToListAsync(cancellationToken);
        }

        return mentors
            .Select(mentor =>
            {
                var mentorClasses = assignedClasses
                    .Where(classItem => classItem.MentorId == mentor.Id)
                    .ToList();
                var mentorSessions = assignedSessions
                    .Where(session => session.MentorId == mentor.Id)
                    .ToList();
                var unavailableReason = targetClass == null
                    ? null
                    : FindUnavailableReason(targetClass, mentorClasses, mentorSessions);
                var includesTargetClass = targetClass?.MentorId == mentor.Id
                    && targetClass.Status is ClassStatus.Upcoming or ClassStatus.InProgress;

                return new AvailableMentorDto(
                    mentor.Id,
                    mentor.FullName,
                    mentor.Email,
                    mentor.Phone,
                    mentor.AvatarUrl,
                    mentorClasses.Count + (includesTargetClass ? 1 : 0),
                    unavailableReason == null,
                    unavailableReason);
            })
            .ToList();
    }

    private static string? FindUnavailableReason(
        Class targetClass,
        IReadOnlyCollection<Class> mentorClasses,
        IReadOnlyCollection<Session> mentorSessions)
    {
        var targetSessions = targetClass.Sessions
            .Where(session => session.Status == SessionStatus.Upcoming)
            .ToList();

        var sessionConflict = targetSessions.FirstOrDefault(targetSession =>
            mentorSessions.Any(otherSession =>
                targetSession.SessionDate == otherSession.SessionDate
                && targetSession.StartTime < otherSession.EndTime
                && targetSession.EndTime > otherSession.StartTime));

        if (sessionConflict != null)
        {
            return $"Trùng buổi học khác ngày {sessionConflict.SessionDate:dd/MM/yyyy}.";
        }

        foreach (var otherClass in mentorClasses)
        {
            if (targetClass.ScheduleSlots is not { Count: > 0 }
                || !ScheduleFormatter.DoDateRangesOverlap(
                    targetClass.StartDate,
                    targetClass.EndDate,
                    otherClass.StartDate,
                    otherClass.EndDate))
            {
                continue;
            }

            var slotConflict = ScheduleFormatter.FindSlotConflict(
                targetClass.ScheduleSlots,
                otherClass.ScheduleSlots);
            if (slotConflict != null)
            {
                var day = ScheduleFormatter.ToVietnameseDayOfWeek(slotConflict.Value.Slot1.DayOfWeek);
                return $"Trùng lịch định kỳ với lớp {otherClass.Name} vào {day}.";
            }
        }

        if (targetClass.ScheduleSlots is not { Count: > 0 }
            || !targetClass.StartDate.HasValue
            || !targetClass.EndDate.HasValue)
        {
            return null;
        }

        var generatedSessionConflict = mentorSessions.FirstOrDefault(otherSession =>
            otherSession.SessionDate >= targetClass.StartDate.Value
            && otherSession.SessionDate <= targetClass.EndDate.Value
            && targetClass.ScheduleSlots.Any(slot =>
                slot.DayOfWeek == otherSession.SessionDate.DayOfWeek
                && slot.StartTime < otherSession.EndTime
                && slot.EndTime > otherSession.StartTime));

        if (generatedSessionConflict != null)
        {
            return $"Trùng buổi học khác ngày {generatedSessionConflict.SessionDate:dd/MM/yyyy}.";
        }

        return null;
    }
}
