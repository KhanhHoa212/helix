using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Notifications;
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
    private readonly IAppNotificationPublisher _publisher;

    public AssignMentorToClassCommandHandler(
        IApplicationDbContext context,
        IAppNotificationPublisher publisher,
        IDateTimeService clock)
    {
        _context = context;
        _publisher = publisher;
        _clock = clock;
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

        if (targetClass.Status == ClassStatus.Completed)
        {
            throw new ConflictException("The mentor of a completed class cannot be changed.");
        }

        AcademicDeliveryPolicy.RequireOpenCourse(targetClass.Course.Status, targetClass.Course.Program.Status);
        // A class may change hands mid-course (e.g. the mentor leaves). Only Upcoming sessions move to
        // the new mentor below; delivered sessions keep their mentor, so attendance history is unchanged.
        // Assignments and grading follow Class.MentorId, so they pass to the new mentor as well.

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

        var oldMentorId = targetClass.MentorId;
        var isClassMentorChanged = oldMentorId != mentor.Id;
        var hasSessionMentorChanged = upcomingSessions.Any(s => s.MentorId != mentor.Id);

        targetClass.MentorId = mentor.Id;
        foreach (var s in upcomingSessions)
        {
            s.MentorId = mentor.Id;
        }

        if (isClassMentorChanged || hasSessionMentorChanged)
        {
            var notificationTitle = $"Phân công phụ trách lớp {targetClass.Name}";
            var notificationContent = $"Bạn đã được phân công làm Giảng viên phụ trách lớp {targetClass.Name} thuộc khóa học {targetClass.Course.Name}.";
            var notificationLink = $"/mentor/classes/{targetClass.Id}";

            _publisher.Enqueue(mentor.Id, NotificationType.MentorAssigned, notificationTitle, notificationContent, notificationLink);

            if (oldMentorId.HasValue && oldMentorId.Value != mentor.Id)
            {
                var oldMentorTitle = $"Điều chỉnh phân công lớp {targetClass.Name}";
                var oldMentorContent = $"Bạn không còn phụ trách lớp {targetClass.Name} thuộc khóa học {targetClass.Course.Name}.";
                _publisher.Enqueue(oldMentorId.Value, NotificationType.MentorAssigned, oldMentorTitle, oldMentorContent, "/mentor/classes");
            }

            var activeStudentIds = targetClass.Enrollments
                .Where(e => e.Status == EnrollmentStatus.Active)
                .Select(e => e.StudentId)
                .ToList();

            if (activeStudentIds.Count > 0)
            {
                var studentTitle = $"Cập nhật giảng viên - {targetClass.Name}";
                var studentContent = $"Lớp {targetClass.Name} đã được phân công giảng viên phụ trách mới: {mentor.FullName}.";
                _publisher.EnqueueMany(activeStudentIds, NotificationType.MentorAssigned, studentTitle, studentContent, "/student/courses");
            }
        }

        await _context.SaveChangesAsync(cancellationToken);
        await _publisher.DispatchQueuedRealtimeAsync(cancellationToken);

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
