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

    public UpdateSessionScheduleCommandHandler(IApplicationDbContext context, ICurrentUserService currentUser, IDateTimeService clock)
    {
        _context = context;
        _currentUser = currentUser;
        _clock = clock;
    }

    public async Task<SessionDto> Handle(UpdateSessionScheduleCommand request, CancellationToken cancellationToken)
    {
        var classId = await _context.Sessions.AsNoTracking().Where(s => s.Id == request.SessionId)
            .Select(s => (long?)s.ClassId).SingleOrDefaultAsync(cancellationToken)
            ?? throw new NotFoundException(nameof(Session), request.SessionId);
        SessionDto result = null!;
        await _context.ExecuteClassScheduleAsync(classId, async token =>
            result = await UpdateLockedAsync(request, token), cancellationToken);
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

        SessionAccess.RequireCoordinator(actor);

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

        session.SessionDate = request.SessionDate;
        session.MentorId = request.MentorId;
        session.Mentor = mentor;
        session.StartTime = request.StartTime;
        session.EndTime = request.EndTime;
        session.MeetingLink = string.IsNullOrWhiteSpace(request.MeetingLink) ? null : request.MeetingLink.Trim();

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
        session.UpdatedAt);
}
