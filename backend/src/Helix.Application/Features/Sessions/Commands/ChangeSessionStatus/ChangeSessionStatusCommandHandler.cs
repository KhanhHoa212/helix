using Helix.Application.Common.Exceptions;
using Helix.Application.Features.Classes.Common;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Sessions.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Sessions.Commands.ChangeSessionStatus;

public class ChangeSessionStatusCommandHandler : IRequestHandler<ChangeSessionStatusCommand, SessionDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IDateTimeService _clock;

    public ChangeSessionStatusCommandHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser,
        IDateTimeService clock)
    {
        _context = context;
        _currentUser = currentUser;
        _clock = clock;
    }

    public async Task<SessionDto> Handle(ChangeSessionStatusCommand request, CancellationToken cancellationToken)
    {
        var classId = await _context.Sessions.AsNoTracking().Where(s => s.Id == request.SessionId)
            .Select(s => (long?)s.ClassId).SingleOrDefaultAsync(cancellationToken)
            ?? throw new NotFoundException(nameof(Session), request.SessionId);
        SessionDto result = null!;
        await _context.ExecuteClassScheduleAsync(classId, async token =>
            result = await ChangeLockedAsync(request, token), cancellationToken);
        return result;
    }

    private async Task<SessionDto> ChangeLockedAsync(ChangeSessionStatusCommand request, CancellationToken cancellationToken)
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

        if (request.Status == SessionStatus.Cancelled)
        {
            SessionAccess.RequireCoordinator(actor);
        }
        else
        {
            SessionAccess.RequireAssignedMentor(actor, session.MentorId);
        }

        if (session.Status != SessionStatus.Upcoming)
        {
            throw new ConflictException("Only an upcoming session may be completed or cancelled.");
        }

        if (session.UpdatedAt != request.ExpectedUpdatedAt)
        {
            throw new ConflictException("The session was changed by another request. Refresh and try again.");
        }

        if (request.Status == SessionStatus.Cancelled)
        {
            AcademicDeliveryPolicy.RequireOpenCourse(session.Class.Course.Status, session.Class.Course.Program.Status);
            if (session.Class.Status is ClassStatus.Completed or ClassStatus.Archived)
                throw new ConflictException("This class is completed or archived. Its sessions cannot be cancelled.");
            var hasAttendance = await _context.AttendanceRecords.AsNoTracking()
                .AnyAsync(a => a.SessionId == session.Id, cancellationToken);
            AcademicDeliveryPolicy.RequireUnstartedSession(session, hasAttendance, _clock.UtcNow);
        }

        if (request.Status == SessionStatus.Done
            && !SessionJoinWindow.HasEnded(session.SessionDate, session.EndTime, _clock.UtcNow))
        {
            throw new ConflictException("The session cannot be completed before its scheduled end time.");
        }

        session.Status = request.Status;

        try
        {
            await _context.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException exception)
        {
            throw new ConflictException("The session was changed by another request. Refresh and try again.", exception);
        }

        return new SessionDto(
            session.Id, session.ClassId, session.Class.Name, session.MentorId, session.Mentor.FullName,
            session.SessionDate, session.StartTime, session.EndTime, session.Status,
            session.MeetingLink, session.RecordingLink, session.Notes, session.CreatedAt, session.UpdatedAt);
    }
}
