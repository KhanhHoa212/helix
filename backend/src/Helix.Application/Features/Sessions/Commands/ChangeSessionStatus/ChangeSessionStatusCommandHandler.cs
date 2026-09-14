using Helix.Application.Common.Exceptions;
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
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);
        var session = await _context.Sessions
            .Include(item => item.Class)
                .ThenInclude(classEntity => classEntity.Course)
                .ThenInclude(course => course.Program)
            .Include(item => item.Mentor)
            .SingleOrDefaultAsync(item => item.Id == request.SessionId, cancellationToken);

        if (session is null)
        {
            throw new NotFoundException(nameof(Session), request.SessionId);
        }

        if (request.Status == SessionStatus.Cancelled)
        {
            SessionAccess.RequireOwningCoordinator(actor, session.Class.Course.Program.CoordinatorId);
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
