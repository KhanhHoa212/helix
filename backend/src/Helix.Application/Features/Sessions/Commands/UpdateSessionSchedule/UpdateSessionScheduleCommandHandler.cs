using Helix.Application.Features.Classes.Common;
using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Sessions.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Sessions.Commands.UpdateSessionSchedule;

public class UpdateSessionScheduleCommandHandler : IRequestHandler<UpdateSessionScheduleCommand, SessionDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IDateTimeService _clock;
    private readonly IAppNotificationPublisher _publisher;

    public UpdateSessionScheduleCommandHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser,
        IDateTimeService clock,
        IAppNotificationPublisher publisher)
    {
        _context = context;
        _currentUser = currentUser;
        _clock = clock;
        _publisher = publisher;
    }

    public async Task<SessionDto> Handle(UpdateSessionScheduleCommand request, CancellationToken cancellationToken)
    {
        var classId = await _context.Sessions.AsNoTracking().Where(s => s.Id == request.SessionId)
            .Select(s => (long?)s.ClassId).SingleOrDefaultAsync(cancellationToken)
            ?? throw new NotFoundException(nameof(Session), request.SessionId);
        SessionDto result = null!;
        await _context.ExecuteClassScheduleAsync(classId, async token =>
            result = await UpdateLockedAsync(request, token), cancellationToken);
        await _publisher.DispatchQueuedRealtimeAsync(cancellationToken);
        return result;
    }

    private async Task<SessionDto> UpdateLockedAsync(UpdateSessionScheduleCommand request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);
        var session = await _context.Sessions
            .Include(item => item.Class).ThenInclude(c => c.Course).ThenInclude(c => c.Program)
            .Include(item => item.Mentor)
            .SingleOrDefaultAsync(item => item.Id == request.SessionId, cancellationToken);

        if (session is null)
        {
            throw new NotFoundException(nameof(Session), request.SessionId);
        }

        SessionAccess.RequireScheduleManager(actor);
        await Timetable.TimetableSlotPolicy.RequireAsync(_context,
            [(request.StartTime, request.EndTime)], cancellationToken);

        if (session.Status != SessionStatus.Upcoming)
        {
            throw new ConflictException("Only an upcoming session can be rescheduled.");
        }

        if (session.UpdatedAt != request.ExpectedUpdatedAt)
        {
            throw new ConflictException("The session was changed by another request. Refresh and try again.");
        }

        var hasAttendance = await _context.AttendanceRecords.AsNoTracking()
            .AnyAsync(a => a.SessionId == session.Id, cancellationToken);
        AcademicDeliveryPolicy.RequireUnstartedSession(session, hasAttendance, _clock.UtcNow);
        AcademicDeliveryPolicy.RequireFutureSession(request.SessionDate, request.StartTime, _clock.UtcNow);

        AcademicPeriodPolicy.RequireClassPeriod(session.Class, session.Class.StartDate, session.Class.EndDate);
        if (session.Class.StartDate.HasValue && request.SessionDate < session.Class.StartDate.Value
            || session.Class.EndDate.HasValue && request.SessionDate > session.Class.EndDate.Value)
        {
            throw new ConflictException("Session date must be within the class date range.");
        }

        AcademicDeliveryPolicy.RequireOpenCourse(session.Class.Course.Status, session.Class.Course.Program.Status);
        if (session.Class.Status is ClassStatus.Completed or ClassStatus.Archived)
            throw new ConflictException("This class is completed or archived. Its sessions cannot be rescheduled.");

        var mentor = await _context.Users
            .SingleOrDefaultAsync(user => user.Id == request.MentorId
                && user.Role == UserRole.Mentor
                && user.Status == UserStatus.Active, cancellationToken);

        if (mentor is null)
        {
            throw new ConflictException("The selected mentor does not exist or is not active.");
        }

        await SessionAccess.EnsureNoOverlapAsync(
            _context,
            session.ClassId,
            request.MentorId,
            request.SessionDate,
            request.StartTime,
            request.EndTime,
            session.Id,
            cancellationToken);

        var oldDate = session.SessionDate;
        var oldStartTime = session.StartTime;
        var oldEndTime = session.EndTime;
        var oldMentorId = session.MentorId;
        var oldMeetingLink = session.MeetingLink;
        var newMeetingLink = string.IsNullOrWhiteSpace(request.MeetingLink) ? null : request.MeetingLink.Trim();

        var dateChanged = oldDate != request.SessionDate;
        var timeChanged = oldStartTime != request.StartTime || oldEndTime != request.EndTime;
        var mentorChanged = oldMentorId != request.MentorId;
        var linkChanged = oldMeetingLink != newMeetingLink;

        session.SessionDate = request.SessionDate;
        session.MentorId = request.MentorId;
        session.Mentor = mentor;
        session.StartTime = request.StartTime;
        session.EndTime = request.EndTime;
        session.MeetingLink = newMeetingLink;

        if (dateChanged || timeChanged || mentorChanged || linkChanged)
        {
            var studentIds = await _context.Enrollments.AsNoTracking()
                .Where(e => e.ClassId == session.ClassId && e.Status == EnrollmentStatus.Active && e.StudentId != actor.Id)
                .Select(e => e.StudentId)
                .ToListAsync(cancellationToken);

            var title = (dateChanged || timeChanged)
                ? $"Đổi lịch buổi học - {session.Class.Name}"
                : linkChanged && !mentorChanged
                    ? $"Cập nhật link phòng học - {session.Class.Name}"
                    : mentorChanged && !linkChanged
                        ? $"Cập nhật giảng viên - {session.Class.Name}"
                        : $"Cập nhật buổi học - {session.Class.Name}";
            var content = BuildNotificationContent(
                oldDate, oldStartTime, oldEndTime,
                request.SessionDate, request.StartTime, request.EndTime,
                mentor.FullName,
                dateChanged, timeChanged, mentorChanged, linkChanged);

            _publisher.EnqueueMany(studentIds, NotificationType.SessionChanged, title, content, "/student/timetable");

            if (mentorChanged)
            {
                if (oldMentorId != actor.Id)
                {
                    var oldMentorTitle = $"Điều chỉnh phân công buổi học - {session.Class.Name}";
                    var oldMentorContent = $"Bạn không còn phụ trách buổi học ngày {oldDate:dd/MM/yyyy} ({oldStartTime:HH\\:mm} - {oldEndTime:HH\\:mm}) của lớp {session.Class.Name}.";
                    _publisher.Enqueue(oldMentorId, NotificationType.SessionChanged, oldMentorTitle, oldMentorContent, "/mentor/timetable");
                }

                if (request.MentorId != actor.Id)
                {
                    var newMentorTitle = $"Phân công buổi học mới - {session.Class.Name}";
                    var newMentorContent = $"Bạn được phân công phụ trách buổi học ngày {request.SessionDate:dd/MM/yyyy} ({request.StartTime:HH\\:mm} - {request.EndTime:HH\\:mm}) của lớp {session.Class.Name}.";
                    _publisher.Enqueue(request.MentorId, NotificationType.SessionChanged, newMentorTitle, newMentorContent, "/mentor/timetable");
                }
            }
            else if (request.MentorId != actor.Id)
            {
                _publisher.Enqueue(request.MentorId, NotificationType.SessionChanged, title, content, "/mentor/timetable");
            }
        }

        try
        {
            await _context.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException exception)
        {
            throw new ConflictException("The session was changed by another request. Refresh and try again.", exception);
        }
        return ToDto(session);
    }

    private static string BuildNotificationContent(
        DateOnly oldDate, TimeOnly oldStart, TimeOnly oldEnd,
        DateOnly newDate, TimeOnly newStart, TimeOnly newEnd,
        string mentorName,
        bool dateChanged, bool timeChanged, bool mentorChanged, bool linkChanged)
    {
        var parts = new List<string>();

        if (dateChanged)
        {
            parts.Add($"dời từ ngày {oldDate:dd/MM/yyyy} ({oldStart:HH\\:mm} - {oldEnd:HH\\:mm}) sang ngày {newDate:dd/MM/yyyy} ({newStart:HH\\:mm} - {newEnd:HH\\:mm})");
        }
        else if (timeChanged)
        {
            parts.Add($"ngày {newDate:dd/MM/yyyy} đổi giờ từ {oldStart:HH\\:mm} - {oldEnd:HH\\:mm} sang {newStart:HH\\:mm} - {newEnd:HH\\:mm}");
        }
        else
        {
            parts.Add($"ngày {newDate:dd/MM/yyyy} ({newStart:HH\\:mm} - {newEnd:HH\\:mm})");
        }

        if (mentorChanged)
        {
            parts.Add($"thay đổi giảng viên phụ trách thành {mentorName}");
        }

        if (linkChanged)
        {
            parts.Add("cập nhật link phòng học");
        }

        if (dateChanged)
        {
            var extra = parts.Skip(1).ToList();
            return extra.Count > 0
                ? $"Buổi học được {parts[0]} (đồng thời {string.Join(", ", extra)})."
                : $"Buổi học được {parts[0]}.";
        }

        if (timeChanged)
        {
            var extra = parts.Skip(1).ToList();
            return extra.Count > 0
                ? $"Buổi học {parts[0]} (đồng thời {string.Join(", ", extra)})."
                : $"Buổi học {parts[0]}.";
        }

        return $"Buổi học {parts[0]} đã {string.Join(" và ", parts.Skip(1))}.";
    }

    private static SessionDto ToDto(Session session) => new(
        session.Id,
        session.ClassId,
        session.Class.Name,
        session.MentorId,
        session.Mentor.FullName,
        session.SessionDate,
        session.StartTime,
        session.EndTime,
        session.Status,
        session.MeetingLink,
        session.RecordingLink,
        session.Notes,
        session.CreatedAt,
        session.UpdatedAt,
        HasMeetingLink: session.Status != SessionStatus.Cancelled && !string.IsNullOrWhiteSpace(session.MeetingLink));
}
