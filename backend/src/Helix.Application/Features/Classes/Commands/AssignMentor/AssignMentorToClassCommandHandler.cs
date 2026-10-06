using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Classes.Common;
using Helix.Application.Features.Classes.DTOs;
using Helix.Application.Features.Notifications.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Classes.Commands.AssignMentor;

public class AssignMentorToClassCommandHandler : IRequestHandler<AssignMentorToClassCommand, ClassDto>
{
    private readonly IApplicationDbContext _context;
    private readonly IDateTimeService _clock;
    private readonly INotificationRealtimeService _realtimeService;

    public AssignMentorToClassCommandHandler(
        IApplicationDbContext context,
        IDateTimeService clock,
        INotificationRealtimeService realtimeService)
    {
        _context = context;
        _clock = clock;
        _realtimeService = realtimeService;
    }

    public async Task<ClassDto> Handle(AssignMentorToClassCommand request, CancellationToken cancellationToken)
    {
        var targetClass = await _context.Classes
            .Include(c => c.Course)
                .ThenInclude(co => co.Program)
            .Include(c => c.Enrollments)
            .Include(c => c.Sessions)
            .FirstOrDefaultAsync(c => c.Id == request.ClassId, cancellationToken);

        if (targetClass == null)
        {
            throw new NotFoundException(nameof(Class), request.ClassId);
        }

        if (targetClass.Status == ClassStatus.Archived)
        {
            throw new ConflictException("Không thể phân công Mentor cho lớp học đã được lưu trữ (Archived).");
        }

        var mentor = await _context.Users
            .AsNoTracking()
            .FirstOrDefaultAsync(u => u.Id == request.MentorId, cancellationToken);

        if (mentor == null)
        {
            throw new NotFoundException(nameof(User), request.MentorId);
        }

        if (mentor.Role != UserRole.Mentor)
        {
            throw new ConflictException("Người dùng được chỉ định không có vai trò Giảng viên/Mentor.");
        }

        if (mentor.Status != UserStatus.Active)
        {
            throw new ConflictException("Mentor được chỉ định hiện không hoạt động (Inactive).");
        }

        var upcomingSessions = targetClass.Sessions
            .Where(s => s.Status == SessionStatus.Upcoming)
            .ToList();

        foreach (var s in upcomingSessions)
        {
            var hasConflict = await _context.Sessions
                .AsNoTracking()
                .AnyAsync(existing =>
                    existing.Id != s.Id
                    && existing.SessionDate == s.SessionDate
                    && existing.Status != SessionStatus.Cancelled
                    && s.StartTime < existing.EndTime
                    && s.EndTime > existing.StartTime
                    && existing.MentorId == mentor.Id,
                    cancellationToken);

            if (hasConflict)
            {
                throw new ConflictException($"Mentor {mentor.FullName} đã có lịch giảng dạy khác vào ngày {s.SessionDate:dd/MM/yyyy} ({s.StartTime:HH\\:mm} - {s.EndTime:HH\\:mm}). Không thể phân công.");
            }
        }

        // Check slot conflicts if targetClass has ScheduleSlots configured
        if (targetClass.ScheduleSlots != null && targetClass.ScheduleSlots.Count > 0)
        {
            var otherMentorClasses = await _context.Classes
                .AsNoTracking()
                .Include(c => c.Sessions)
                .Where(c => c.MentorId == mentor.Id && c.Id != targetClass.Id && c.Status != ClassStatus.Archived && c.Status != ClassStatus.Completed)
                .ToListAsync(cancellationToken);

            foreach (var other in otherMentorClasses)
            {
                if (ScheduleFormatter.DoDateRangesOverlap(targetClass.StartDate, targetClass.EndDate, other.StartDate, other.EndDate))
                {
                    if (other.ScheduleSlots != null && other.ScheduleSlots.Count > 0)
                    {
                        var conflict = ScheduleFormatter.FindSlotConflict(targetClass.ScheduleSlots, other.ScheduleSlots);
                        if (conflict != null)
                        {
                            var (slot1, slot2) = conflict.Value;
                            var dayName = ScheduleFormatter.ToVietnameseDayOfWeek(slot1.DayOfWeek);
                            throw new ConflictException(
                                $"Mentor {mentor.FullName} đã có lịch dạy lớp \"{other.Name}\" vào {dayName} ({slot2.StartTime:HH\\:mm} - {slot2.EndTime:HH\\:mm}), bị trùng với khung giờ ({slot1.StartTime:HH\\:mm} - {slot1.EndTime:HH\\:mm}) của lớp này.");
                        }
                    }

                    if (targetClass.StartDate.HasValue && targetClass.EndDate.HasValue)
                    {
                        var activeOtherSessions = other.Sessions.Where(s => s.Status != SessionStatus.Cancelled).ToList();
                        var curDate = targetClass.StartDate.Value;
                        while (curDate <= targetClass.EndDate.Value)
                        {
                            var matchingSlot = targetClass.ScheduleSlots.FirstOrDefault(s => s.DayOfWeek == curDate.DayOfWeek);
                            if (matchingSlot != null)
                            {
                                var sessConflict = activeOtherSessions.FirstOrDefault(s =>
                                    s.SessionDate == curDate
                                    && matchingSlot.StartTime < s.EndTime
                                    && matchingSlot.EndTime > s.StartTime);

                                if (sessConflict != null)
                                {
                                    var dayName = ScheduleFormatter.ToVietnameseDayOfWeek(matchingSlot.DayOfWeek);
                                    throw new ConflictException(
                                        $"Mentor {mentor.FullName} đã có buổi học lớp \"{other.Name}\" vào ngày {curDate:dd/MM/yyyy} ({sessConflict.StartTime:HH\\:mm} - {sessConflict.EndTime:HH\\:mm}), bị trùng với khung giờ ({matchingSlot.StartTime:HH\\:mm} - {matchingSlot.EndTime:HH\\:mm}).");
                                }
                            }
                            curDate = curDate.AddDays(1);
                        }
                    }
                }
            }
        }

        targetClass.MentorId = mentor.Id;
        foreach (var s in upcomingSessions)
        {
            s.MentorId = mentor.Id;
        }

        var now = new DateTimeOffset(DateTime.SpecifyKind(_clock.UtcNow, DateTimeKind.Utc));
        var notificationTitle = $"Phân công phụ trách lớp {targetClass.Name}";
        var notificationContent = $"Bạn đã được phân công làm Giảng viên phụ trách lớp {targetClass.Name} thuộc khóa học {targetClass.Course.Name}.";
        var notificationLink = $"/mentor/classes/{targetClass.Id}";

        _context.Notifications.Add(new Notification
        {
            UserId = mentor.Id,
            Type = NotificationType.System,
            Title = notificationTitle,
            Content = notificationContent,
            LinkUrl = notificationLink,
            CreatedAt = now,
            IsRead = false
        });

        await _context.SaveChangesAsync(cancellationToken);

        await _realtimeService.PushNotificationAsync(mentor.Id, new NotificationDto
        {
            Type = NotificationType.System,
            Title = notificationTitle,
            Content = notificationContent,
            LinkUrl = notificationLink,
            CreatedAt = now,
            IsRead = false
        }, cancellationToken);

        var activeCount = targetClass.Enrollments.Count(e => e.Status == EnrollmentStatus.Active);

        return new ClassDto(
            targetClass.Id,
            targetClass.CourseId,
            targetClass.Course.Name,
            targetClass.Course.ProgramId,
            targetClass.Course.Program.Name,
            targetClass.Name,
            targetClass.Capacity,
            targetClass.Status,
            mentor.Id,
            mentor.FullName,
            targetClass.StartDate,
            targetClass.EndDate,
            targetClass.SchedulePattern,
            activeCount,
            targetClass.Sessions.Count,
            targetClass.CreatedAt,
            targetClass.UpdatedAt,
            targetClass.ScheduleSlots?.Select(s => new ClassScheduleSlotDto(s.DayOfWeek, s.StartTime, s.EndTime)).ToList()
        );
    }
}
