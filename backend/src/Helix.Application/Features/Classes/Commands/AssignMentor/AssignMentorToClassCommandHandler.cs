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
        INotificationRealtimeService realtimeService,
        IDateTimeService clock)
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
            .Include(c => c.Sessions).ThenInclude(s => s.AttendanceRecords)
            .FirstOrDefaultAsync(c => c.Id == request.ClassId, cancellationToken);

        if (targetClass == null)
        {
            throw new NotFoundException(nameof(Class), request.ClassId);
        }

        if (targetClass.Status == ClassStatus.Archived)
        {
            throw new ConflictException("Không thể phân công Mentor cho lớp học đã được lưu trữ (Archived).");
        }

        AcademicDeliveryPolicy.RequireOpenCourse(targetClass.Course.Status, targetClass.Course.Program.Status);
        AcademicDeliveryPolicy.RequireBeforeDelivery(targetClass, _clock.UtcNow);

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

        await MentorScheduleConflictChecker.EnsureAsync(_context, targetClass, mentor.Id, cancellationToken);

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
