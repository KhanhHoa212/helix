using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Classes.Common;
using Helix.Application.Features.Classes.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Classes.Commands.GenerateSessions;

public class GenerateSessionsCommandHandler : IRequestHandler<GenerateSessionsCommand, IReadOnlyList<SessionSummaryDto>>
{
    private readonly IApplicationDbContext _context;
    private readonly IDateTimeService _clock;

    public GenerateSessionsCommandHandler(IApplicationDbContext context, IDateTimeService clock)
    {
        _context = context;
        _clock = clock;
    }

    public async Task<IReadOnlyList<SessionSummaryDto>> Handle(GenerateSessionsCommand request, CancellationToken cancellationToken)
    {
        var targetClass = await _context.Classes
            .Include(c => c.Course).ThenInclude(c => c.Program)
            .Include(c => c.Mentor)
            .Include(c => c.Sessions).ThenInclude(s => s.AttendanceRecords)
            .FirstOrDefaultAsync(c => c.Id == request.ClassId, cancellationToken);

        if (targetClass == null)
        {
            throw new NotFoundException(nameof(Class), request.ClassId);
        }

        if (targetClass.Status is ClassStatus.Completed or ClassStatus.Archived)
        {
            throw new ConflictException("Không thể sinh lịch học cho lớp học đã kết thúc hoặc lưu trữ.");
        }

        if (!targetClass.MentorId.HasValue)
        {
            throw new ConflictException("Lớp học chưa có Mentor phụ trách. Vui lòng phân công Mentor trước khi sinh lịch học.");
        }

        AcademicDeliveryPolicy.RequireOpenCourse(targetClass.Course.Status, targetClass.Course.Program.Status);
        AcademicDeliveryPolicy.RequireBeforeDelivery(targetClass, _clock.UtcNow);

        if (targetClass.Mentor is not { Role: UserRole.Mentor, Status: UserStatus.Active })
            throw new ConflictException("The class mentor is no longer active. Assign an active mentor before generating sessions.");

        if ((targetClass.StartDate.HasValue && request.StartDate < targetClass.StartDate.Value)
            || (targetClass.EndDate.HasValue && request.EndDate > targetClass.EndDate.Value))
        {
            throw new ConflictException("Khoảng ngày sinh buổi học phải nằm trong thời gian hoạt động của lớp.");
        }

        List<ClassScheduleSlot>? domainSlots = null;
        if (request.Slots != null && request.Slots.Count > 0)
        {
            domainSlots = request.Slots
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
        else if (!request.StartTime.HasValue || !request.EndTime.HasValue)
        {
            throw new ConflictException("Vui lòng cung cấp giờ học hoặc danh sách khung giờ (Slots).");
        }

        var candidate = new Class
        {
            Id = targetClass.Id,
            Course = targetClass.Course,
            Status = targetClass.Status,
            StartDate = request.StartDate,
            EndDate = request.EndDate,
            ScheduleSlots = domainSlots
        };
        var mentorId = targetClass.MentorId.Value;
        var newSessions = new List<Session>();
        var currentDate = request.StartDate;

        while (currentDate <= request.EndDate)
        {
            if (domainSlots != null)
            {
                var matchingSlots = domainSlots.Where(s => s.DayOfWeek == currentDate.DayOfWeek).ToList();
                foreach (var slot in matchingSlots)
                {
                    var session = new Session
                    {
                        ClassId = request.ClassId,
                        MentorId = mentorId,
                        SessionDate = currentDate,
                        StartTime = slot.StartTime,
                        EndTime = slot.EndTime,
                        Status = SessionStatus.Upcoming,
                        MeetingLink = request.MeetingLink?.Trim(),
                        Notes = request.Notes?.Trim()
                    };
                    newSessions.Add(session);
                }
            }
            else if (request.DaysOfWeek.Contains(currentDate.DayOfWeek))
            {
                var session = new Session
                {
                    ClassId = request.ClassId,
                    MentorId = mentorId,
                    SessionDate = currentDate,
                    StartTime = request.StartTime!.Value,
                    EndTime = request.EndTime!.Value,
                    Status = SessionStatus.Upcoming,
                    MeetingLink = request.MeetingLink?.Trim(),
                    Notes = request.Notes?.Trim()
                };

                newSessions.Add(session);
            }

            currentDate = currentDate.AddDays(1);
        }

        if (newSessions.Count == 0)
        {
            throw new ConflictException("Lịch học đã chọn không tạo ra buổi học nào trong khoảng ngày này.");
        }

        // Even Draft programs must respect existing reservations once they create dated sessions.
        candidate.Sessions = newSessions;
        await MentorScheduleConflictChecker.EnsureAsync(_context, candidate, mentorId, cancellationToken);

        if (newSessions.Count > 0)
        {
            var existingSessions = await _context.Sessions
                .AsNoTracking()
                .Where(existing =>
                    existing.SessionDate >= request.StartDate
                    && existing.SessionDate <= request.EndDate
                    && existing.Status != SessionStatus.Cancelled
                    && (existing.ClassId == request.ClassId || existing.MentorId == mentorId))
                .ToListAsync(cancellationToken);

            foreach (var s in newSessions)
            {
                var hasConflict = existingSessions.Any(existing =>
                    existing.SessionDate == s.SessionDate
                    && s.StartTime < existing.EndTime
                    && s.EndTime > existing.StartTime);

                if (hasConflict)
                {
                    throw new ConflictException($"Buổi học ngày {s.SessionDate:dd/MM/yyyy} ({s.StartTime:HH\\:mm} - {s.EndTime:HH\\:mm}) bị trùng với lịch dạy khác của lớp hoặc Mentor.");
                }
            }

            _context.Sessions.AddRange(newSessions);
            await _context.SaveChangesAsync(cancellationToken);
        }

        return newSessions
            .Select(s => new SessionSummaryDto(
                s.Id,
                s.ClassId,
                s.SessionDate,
                s.StartTime,
                s.EndTime,
                s.Status,
                s.MeetingLink,
                s.RecordingLink,
                s.Notes
            ))
            .ToList();
    }
}
