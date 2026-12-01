using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Classes.Common;
using Helix.Application.Features.Classes.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Classes.Commands.UpdateClass;

public class UpdateClassCommandHandler : IRequestHandler<UpdateClassCommand, ClassDto>
{
    private readonly IApplicationDbContext _context;
    private readonly IDateTimeService _clock;
    private readonly IAppNotificationPublisher? _publisher;

    public UpdateClassCommandHandler(
        IApplicationDbContext context,
        IDateTimeService clock,
        IAppNotificationPublisher? publisher = null)
    {
        _context = context;
        _clock = clock;
        _publisher = publisher;
    }

    public async Task<ClassDto> Handle(UpdateClassCommand request, CancellationToken cancellationToken)
    {
        ClassDto result = null!;
        await _context.ExecuteClassScheduleAsync(request.Id, async token =>
            result = await UpdateLockedAsync(request, token), cancellationToken);
        return result;
    }

    private async Task<ClassDto> UpdateLockedAsync(UpdateClassCommand request, CancellationToken cancellationToken)
    {
        var targetClass = await _context.Classes
            .Include(c => c.Course)
                .ThenInclude(co => co.Program)
            .Include(c => c.Mentor)
            .Include(c => c.Enrollments)
            .Include(c => c.Sessions).ThenInclude(s => s.AttendanceRecords)
            .FirstOrDefaultAsync(c => c.Id == request.Id, cancellationToken);

        if (targetClass == null)
        {
            throw new NotFoundException(nameof(Class), request.Id);
        }

        AcademicDeliveryPolicy.RequireOpenCourse(targetClass.Course.Status, targetClass.Course.Program.Status);

        if (targetClass.Status == ClassStatus.Archived || request.Status == ClassStatus.Archived)
            throw new ConflictException("Use the archive action; archived classes cannot be changed through general update.");
        if (request.MentorId != targetClass.MentorId)
            AcademicDeliveryPolicy.RequireBeforeDelivery(targetClass, _clock.UtcNow);

        var started = AcademicDeliveryPolicy.HasDeliveryStarted(targetClass, _clock.UtcNow);
        var slotsChanged = request.ScheduleSlots is not null && !request.ScheduleSlots
            .Select(s => (s.DayOfWeek, s.StartTime, s.EndTime)).OrderBy(s => s)
            .SequenceEqual((targetClass.ScheduleSlots ?? []).Select(s => (s.DayOfWeek, s.StartTime, s.EndTime)).OrderBy(s => s));
        var patternChanged = request.SchedulePattern is not null
            && request.SchedulePattern.Trim() != (targetClass.SchedulePattern ?? "").Trim();
        var periodChanged = request.StartDate != targetClass.StartDate || request.EndDate != targetClass.EndDate;
        if (periodChanged)
            AcademicPeriodPolicy.RequireClassPeriod(targetClass, request.StartDate, request.EndDate);
        if (request.Status == ClassStatus.Completed && targetClass.Status != ClassStatus.Completed)
        {
            var (today, time) = AcademicDeliveryPolicy.LocalTime(_clock.UtcNow);
            if (targetClass.Sessions.Any(s => s.Status != SessionStatus.Cancelled
                && (s.SessionDate > today || s.SessionDate == today && s.EndTime > time)))
                throw new ConflictException("Cannot complete this class while ongoing or future sessions remain. Resolve these sessions first; no sessions will be cancelled automatically.");
        }
        if (targetClass.Status == ClassStatus.Completed && request.Status != ClassStatus.Completed)
            throw new ConflictException("A completed class cannot be reopened through general update. Duplicate its structure for a new delivery.");
        if (started)
        {
            if (slotsChanged || patternChanged || targetClass.StartDate.HasValue && request.StartDate != targetClass.StartDate
                || request.EndDate is null && targetClass.EndDate.HasValue
                || request.EndDate < targetClass.EndDate
                || targetClass.Status != ClassStatus.Upcoming && request.Status == ClassStatus.Upcoming)
                throw new ConflictException("Delivery has started. The weekly template, start date and delivery history are locked. Extend the end date if needed, then manage future sessions individually.");
        }
        else if (targetClass.Sessions.Any(s => s.Status != SessionStatus.Cancelled)
            && (slotsChanged || patternChanged || periodChanged))
            throw new ConflictException("A timetable already exists. Use Review and replace timetable to update its period and weekly schedule together before teaching starts.");

        var activeEnrollmentsCount = targetClass.Enrollments.Count(e => e.Status == EnrollmentStatus.Active);
        if (request.Capacity < activeEnrollmentsCount)
        {
            throw new ConflictException(
                $"Không thể giảm sức chứa xuống {request.Capacity} vì lớp đang có {activeEnrollmentsCount} học viên đang theo học (BR-09).");
        }

        var sessionOutsideDeliveryPeriod = targetClass.Sessions.Any(session =>
            session.Status != SessionStatus.Cancelled
            && (request.StartDate.HasValue && session.SessionDate < request.StartDate.Value
                || request.EndDate.HasValue && session.SessionDate > request.EndDate.Value));

        if (sessionOutsideDeliveryPeriod)
        {
            throw new ConflictException(
                "Không thể thay đổi thời gian hoạt động vì lớp đang có buổi học nằm ngoài khoảng ngày mới. Vui lòng dời hoặc hủy các buổi học đó trước.");
        }

        var oldMentorId = targetClass.MentorId;
        string? mentorName = targetClass.Mentor?.FullName;
        if (request.MentorId != targetClass.MentorId)
        {
            if (request.MentorId.HasValue)
            {
                var mentor = await _context.Users
                    .AsNoTracking()
                    .FirstOrDefaultAsync(u => u.Id == request.MentorId.Value, cancellationToken);

                if (mentor == null)
                {
                    throw new NotFoundException(nameof(User), request.MentorId.Value);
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

                mentorName = mentor.FullName;
                targetClass.MentorId = request.MentorId.Value;
                foreach (var s in upcomingSessions)
                {
                    s.MentorId = mentor.Id;
                }

                if (_publisher is not null)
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
            }
            else
            {
                if (targetClass.Status is ClassStatus.InProgress)
                {
                    throw new ConflictException("Không thể gỡ Mentor khỏi lớp học đang giảng dạy (InProgress). Vui lòng sử dụng tính năng Đổi Mentor.");
                }

                if (targetClass.Status is ClassStatus.Completed)
                {
                    throw new ConflictException("Không thể gỡ Mentor khỏi lớp học đã hoàn thành.");
                }

                if (targetClass.Sessions.Any(s => s.Status != SessionStatus.Cancelled))
                {
                    throw new ConflictException("Lớp học đã có buổi học được thiết lập. Vui lòng sử dụng tính năng Đổi Mentor hoặc xóa các buổi học trước khi gỡ Mentor.");
                }

                targetClass.MentorId = null;
                mentorName = null;

                if (oldMentorId.HasValue && _publisher is not null)
                {
                    var oldMentorTitle = $"Điều chỉnh phân công lớp {targetClass.Name}";
                    var oldMentorContent = $"Bạn không còn phụ trách lớp {targetClass.Name} thuộc khóa học {targetClass.Course.Name}.";
                    _publisher.Enqueue(oldMentorId.Value, NotificationType.MentorAssigned, oldMentorTitle, oldMentorContent, "/mentor/classes");
                }
            }
        }

        List<ClassScheduleSlot>? domainSlots = targetClass.ScheduleSlots;
        if (request.ScheduleSlots != null)
        {
            domainSlots = request.ScheduleSlots.Count > 0
                ? request.ScheduleSlots.Select(s => new ClassScheduleSlot(s.DayOfWeek, s.StartTime, s.EndTime)).ToList()
                : null;

            if (domainSlots != null)
            {
                try
                {
                    ScheduleFormatter.ValidateSlots(domainSlots);
                }
                catch (ArgumentException ex)
                {
                    throw new ConflictException(ex.Message);
                }
            }

            await Sessions.Timetable.TimetableSlotPolicy.RequireAsync(_context, domainSlots, cancellationToken);
            targetClass.ScheduleSlots = domainSlots;
        }

        var pattern = !string.IsNullOrWhiteSpace(request.SchedulePattern)
            ? request.SchedulePattern.Trim()
            : (request.ScheduleSlots != null ? ScheduleFormatter.FormatSchedulePattern(domainSlots) : targetClass.SchedulePattern);

        if (targetClass.MentorId.HasValue)
        {
            var candidate = new Class
            {
                Id = targetClass.Id,
                Course = targetClass.Course,
                Status = request.Status,
                StartDate = request.StartDate,
                EndDate = request.EndDate,
                ScheduleSlots = domainSlots,
                Sessions = targetClass.Sessions.Where(s => s.MentorId == targetClass.MentorId).ToList()
            };
            await MentorScheduleConflictChecker.EnsureAsync(_context, candidate, targetClass.MentorId.Value, cancellationToken);
        }

        targetClass.Name = request.Name.Trim();
        targetClass.Capacity = request.Capacity;
        targetClass.Status = request.Status;
        targetClass.StartDate = request.StartDate;
        targetClass.EndDate = request.EndDate;
        targetClass.SchedulePattern = pattern;

        await _context.SaveChangesAsync(cancellationToken);

        if (_publisher is not null)
        {
            await _publisher.DispatchQueuedRealtimeAsync(cancellationToken);
        }

        return new ClassDto(
            targetClass.Id,
            targetClass.CourseId,
            targetClass.Course.Name,
            targetClass.Course.ProgramId,
            targetClass.Course.Program.Name,
            targetClass.Name,
            targetClass.Capacity,
            targetClass.Status,
            targetClass.MentorId,
            mentorName,
            targetClass.StartDate,
            targetClass.EndDate,
            targetClass.SchedulePattern,
            activeEnrollmentsCount,
            targetClass.Sessions.Count,
            targetClass.CreatedAt,
            targetClass.UpdatedAt,
            targetClass.ScheduleSlots?.Select(s => new ClassScheduleSlotDto(s.DayOfWeek, s.StartTime, s.EndTime)).ToList()
        );
    }
}
