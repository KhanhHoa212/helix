using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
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

    public UpdateClassCommandHandler(IApplicationDbContext context)
    {
        _context = context;
    }

    public async Task<ClassDto> Handle(UpdateClassCommand request, CancellationToken cancellationToken)
    {
        var targetClass = await _context.Classes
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

            targetClass.ScheduleSlots = domainSlots;
        }

        var pattern = !string.IsNullOrWhiteSpace(request.SchedulePattern)
            ? request.SchedulePattern.Trim()
            : (request.ScheduleSlots != null ? ScheduleFormatter.FormatSchedulePattern(domainSlots) : targetClass.SchedulePattern);

        // Check slot conflict with other mentor classes
        if (targetClass.MentorId.HasValue && domainSlots != null && domainSlots.Count > 0)
        {
            var otherMentorClasses = await _context.Classes
                .AsNoTracking()
                .Include(c => c.Sessions)
                .Where(c => c.MentorId == targetClass.MentorId.Value && c.Id != targetClass.Id && c.Status != ClassStatus.Archived && c.Status != ClassStatus.Completed)
                .ToListAsync(cancellationToken);

            foreach (var other in otherMentorClasses)
            {
                if (ScheduleFormatter.DoDateRangesOverlap(request.StartDate, request.EndDate, other.StartDate, other.EndDate))
                {
                    if (other.ScheduleSlots != null && other.ScheduleSlots.Count > 0)
                    {
                        var conflict = ScheduleFormatter.FindSlotConflict(domainSlots, other.ScheduleSlots);
                        if (conflict != null)
                        {
                            var (slot1, slot2) = conflict.Value;
                            var dayName = ScheduleFormatter.ToVietnameseDayOfWeek(slot1.DayOfWeek);
                            throw new ConflictException(
                                $"Mentor {mentorName} đã có lịch dạy lớp \"{other.Name}\" vào {dayName} ({slot2.StartTime:HH\\:mm} - {slot2.EndTime:HH\\:mm}), bị trùng với khung giờ ({slot1.StartTime:HH\\:mm} - {slot1.EndTime:HH\\:mm}) của lớp này.");
                        }
                    }

                    if (request.StartDate.HasValue && request.EndDate.HasValue)
                    {
                        var activeOtherSessions = other.Sessions.Where(s => s.Status != SessionStatus.Cancelled).ToList();
                        var curDate = request.StartDate.Value;
                        while (curDate <= request.EndDate.Value)
                        {
                            var matchingSlot = domainSlots.FirstOrDefault(s => s.DayOfWeek == curDate.DayOfWeek);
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
                                        $"Mentor {mentorName} đã có buổi học lớp \"{other.Name}\" vào ngày {curDate:dd/MM/yyyy} ({sessConflict.StartTime:HH\\:mm} - {sessConflict.EndTime:HH\\:mm}), bị trùng với khung giờ ({matchingSlot.StartTime:HH\\:mm} - {matchingSlot.EndTime:HH\\:mm}).");
                                }
                            }
                            curDate = curDate.AddDays(1);
                        }
                    }
                }
            }
        }

        targetClass.Name = request.Name.Trim();
        targetClass.Capacity = request.Capacity;
        targetClass.Status = request.Status;
        targetClass.StartDate = request.StartDate;
        targetClass.EndDate = request.EndDate;
        targetClass.SchedulePattern = pattern;

        await _context.SaveChangesAsync(cancellationToken);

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
