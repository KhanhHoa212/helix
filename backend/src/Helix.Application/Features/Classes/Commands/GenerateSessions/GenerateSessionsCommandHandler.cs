using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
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

    public GenerateSessionsCommandHandler(IApplicationDbContext context)
    {
        _context = context;
    }

    public async Task<IReadOnlyList<SessionSummaryDto>> Handle(GenerateSessionsCommand request, CancellationToken cancellationToken)
    {
        var targetClass = await _context.Classes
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

        if (newSessions.Count > 0)
        {
            foreach (var s in newSessions)
            {
                var hasConflict = await _context.Sessions
                    .AsNoTracking()
                    .AnyAsync(existing =>
                        existing.SessionDate == s.SessionDate
                        && existing.Status != SessionStatus.Cancelled
                        && s.StartTime < existing.EndTime
                        && s.EndTime > existing.StartTime
                        && (existing.ClassId == s.ClassId || existing.MentorId == s.MentorId),
                        cancellationToken);

                if (hasConflict)
                {
                    throw new ConflictException($"Buổi học ngày {s.SessionDate:dd/MM/yyyy} ({s.StartTime:HH\\:mm} - {s.EndTime:HH\\:mm}) bị trùng với lịch dạy khác của lớp hoặc Mentor.");
                }
            }

            // Sync class schedule slots & date range if not yet set
            if (targetClass.ScheduleSlots == null || targetClass.ScheduleSlots.Count == 0)
            {
                var syncedSlots = domainSlots ?? request.DaysOfWeek
                    .Select(d => new ClassScheduleSlot(d, request.StartTime!.Value, request.EndTime!.Value))
                    .ToList();
                targetClass.ScheduleSlots = syncedSlots;
                if (string.IsNullOrWhiteSpace(targetClass.SchedulePattern))
                {
                    targetClass.SchedulePattern = ScheduleFormatter.FormatSchedulePattern(syncedSlots);
                }
            }

            targetClass.StartDate ??= request.StartDate;
            targetClass.EndDate ??= request.EndDate;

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
