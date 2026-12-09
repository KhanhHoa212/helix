using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Sessions.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Sessions.Commands.UpdateSessionTeachingDetails;

public class UpdateSessionTeachingDetailsCommandHandler : IRequestHandler<UpdateSessionTeachingDetailsCommand, SessionDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IAppNotificationPublisher _publisher;

    public UpdateSessionTeachingDetailsCommandHandler(IApplicationDbContext context, ICurrentUserService currentUser, IAppNotificationPublisher publisher)
    {
        _context = context;
        _currentUser = currentUser;
        _publisher = publisher;
    }

    public async Task<SessionDto> Handle(UpdateSessionTeachingDetailsCommand request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);
        var session = await _context.Sessions
            .Include(item => item.Class)
            .Include(item => item.Mentor)
            .SingleOrDefaultAsync(item => item.Id == request.SessionId, cancellationToken);

        if (session is null)
        {
            throw new NotFoundException(nameof(Session), request.SessionId);
        }

        SessionAccess.RequireAssignedMentor(actor, session.MentorId);

        if (session.Status == SessionStatus.Cancelled)
        {
            throw new ConflictException("A cancelled session cannot be edited.");
        }

        if (session.UpdatedAt != request.ExpectedUpdatedAt)
        {
            throw new ConflictException("The session was changed by another request. Refresh and try again.");
        }

        var nextLink = Normalize(request.MeetingLink);
        var linkChanged = !string.Equals(session.MeetingLink, nextLink, StringComparison.Ordinal);
        session.MeetingLink = nextLink;
        session.RecordingLink = Normalize(request.RecordingLink);
        session.Notes = string.IsNullOrWhiteSpace(request.Notes) ? null : request.Notes.Trim();
        session.Title = Normalize(request.Title);
        if (linkChanged)
        {
            var recipients = await _context.Enrollments.AsNoTracking()
                .Where(e => e.ClassId == session.ClassId && e.Status == EnrollmentStatus.Active)
                .Select(e => e.StudentId).ToListAsync(cancellationToken);
            _publisher.EnqueueMany(recipients, NotificationType.SessionChanged,
                "Đã cập nhật đường dẫn buổi học", session.Class.Name,
                $"/student/classes/{session.ClassId}/sessions/{session.Id}");
        }

        try
        {
            await _context.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException exception)
        {
            throw new ConflictException("The session was changed by another request. Refresh and try again.", exception);
        }

        if (linkChanged) await _publisher.DispatchQueuedRealtimeAsync(cancellationToken);
        return new SessionDto(
            session.Id, session.ClassId, session.Class.Name, session.MentorId, session.Mentor.FullName,
            session.SessionDate, session.StartTime, session.EndTime, session.Status,
            session.MeetingLink, session.RecordingLink, session.Notes, session.CreatedAt, session.UpdatedAt,
            session.Title,
            HasMeetingLink: session.Status != SessionStatus.Cancelled && !string.IsNullOrWhiteSpace(session.MeetingLink));
    }

    private static string? Normalize(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();
}
