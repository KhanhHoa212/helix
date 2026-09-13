using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Classes.Common;
using Helix.Application.Features.Classes.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Classes.Commands.CreateClass;

public class CreateClassCommandHandler : IRequestHandler<CreateClassCommand, ClassDto>
{
    private readonly IApplicationDbContext _context;

    public CreateClassCommandHandler(IApplicationDbContext context)
    {
        _context = context;
    }

    public async Task<ClassDto> Handle(CreateClassCommand request, CancellationToken cancellationToken)
    {
        var course = await _context.Courses
            .AsNoTracking()
            .Include(c => c.Program)
            .FirstOrDefaultAsync(c => c.Id == request.CourseId, cancellationToken);

        if (course == null)
        {
            throw new NotFoundException(nameof(Course), request.CourseId);
        }

        if (course.Status == CourseStatus.Archived)
        {
            throw new ConflictException("Không thể tạo lớp học cho khóa học đã lưu trữ (Archived).");
        }

        string? mentorName = null;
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

            mentorName = mentor.FullName;
        }

        List<ClassScheduleSlot>? domainSlots = null;
        if (request.ScheduleSlots != null && request.ScheduleSlots.Count > 0)
        {
            domainSlots = request.ScheduleSlots
                .Select(s => new ClassScheduleSlot(s.DayOfWeek, s.StartTime, s.EndTime))
                .ToList();

            try
            {
                ScheduleFormatter.ValidateSlots(domainSlots);
            }
            catch (ArgumentException ex)
            {
                throw new ConflictException(ex.Message);
            }
        }

        var pattern = !string.IsNullOrWhiteSpace(request.SchedulePattern)
            ? request.SchedulePattern.Trim()
            : ScheduleFormatter.FormatSchedulePattern(domainSlots);

        // Check schedule conflict if mentor is assigned and slots are defined
        if (request.MentorId.HasValue && domainSlots != null && domainSlots.Count > 0)
        {
            var otherMentorClasses = await _context.Classes
                .AsNoTracking()
                .Include(c => c.Sessions)
                .Where(c => c.MentorId == request.MentorId.Value && c.Status != ClassStatus.Archived && c.Status != ClassStatus.Completed)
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

        var newClass = new Class
        {
            CourseId = request.CourseId,
            Name = request.Name.Trim(),
            Capacity = request.Capacity,
            Status = ClassStatus.Upcoming,
            StartDate = request.StartDate,
            EndDate = request.EndDate,
            SchedulePattern = pattern,
            ScheduleSlots = domainSlots,
            MentorId = request.MentorId
        };

        _context.Classes.Add(newClass);
        await _context.SaveChangesAsync(cancellationToken);

        return new ClassDto(
            newClass.Id,
            newClass.CourseId,
            course.Name,
            course.ProgramId,
            course.Program.Name,
            newClass.Name,
            newClass.Capacity,
            newClass.Status,
            newClass.MentorId,
            mentorName,
            newClass.StartDate,
            newClass.EndDate,
            newClass.SchedulePattern,
            0,
            0,
            newClass.CreatedAt,
            newClass.UpdatedAt,
            domainSlots?.Select(s => new ClassScheduleSlotDto(s.DayOfWeek, s.StartTime, s.EndTime)).ToList()
        );
    }
}
