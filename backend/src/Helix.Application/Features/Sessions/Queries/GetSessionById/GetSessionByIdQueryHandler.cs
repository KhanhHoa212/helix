using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Sessions.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Sessions.Queries.GetSessionById;

public class GetSessionByIdQueryHandler : IRequestHandler<GetSessionByIdQuery, SessionDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IDateTimeService _clock;

    public GetSessionByIdQueryHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser,
        IDateTimeService clock)
    {
        _context = context;
        _currentUser = currentUser;
        _clock = clock;
    }

    public async Task<SessionDto> Handle(
        GetSessionByIdQuery request,
        CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);

        var session = await _context.Sessions
            .AsNoTracking()
            .Where(item => item.Id == request.SessionId)
            .Select(item => new
            {
                Dto = new SessionDto(
                    item.Id,
                    item.ClassId,
                    item.Class.Name,
                    item.MentorId,
                    item.Mentor.FullName,
                    item.SessionDate,
                    item.StartTime,
                    item.EndTime,
                    item.Status,
                    item.MeetingLink,
                    item.RecordingLink,
                    item.Notes,
                    item.CreatedAt,
                    item.UpdatedAt,
                    item.Title,
                    item.SessionMaterials.Count,
                    item.Assignments.Count(a => actor.Role != UserRole.Student || a.Status != AssignmentStatus.Draft),
                    item.Status == SessionStatus.Cancelled ? null : _context.Sessions.Count(previous =>
                        previous.ClassId == item.ClassId && previous.Status != SessionStatus.Cancelled
                        && (previous.SessionDate < item.SessionDate
                            || previous.SessionDate == item.SessionDate && previous.StartTime < item.StartTime
                            || previous.SessionDate == item.SessionDate && previous.StartTime == item.StartTime && previous.Id <= item.Id))),
                item.MentorId
            })
            .SingleOrDefaultAsync(cancellationToken);

        if (session is null)
        {
            throw new NotFoundException(nameof(Session), request.SessionId);
        }

        var canView = actor.Role switch
        {
            UserRole.Coordinator or UserRole.Admin => true,
            UserRole.Mentor => session.MentorId == actor.Id,
            UserRole.Student => await _context.Enrollments.AsNoTracking().AnyAsync(
                enrollment => enrollment.ClassId == session.Dto.ClassId
                    && enrollment.StudentId == actor.Id
                    && enrollment.Status == EnrollmentStatus.Active,
                cancellationToken),
            _ => false
        };

        if (!canView)
        {
            throw new ForbiddenAccessException("The session is outside the user's assigned scope.");
        }

        var hasMeetingLink = session.Dto.Status != SessionStatus.Cancelled
            && !string.IsNullOrWhiteSpace(session.Dto.MeetingLink);

        if (actor.Role != UserRole.Student)
        {
            return session.Dto with { HasMeetingLink = hasMeetingLink };
        }

        return session.Dto with
        {
            MeetingLink = hasMeetingLink ? session.Dto.MeetingLink : null,
            HasMeetingLink = hasMeetingLink,
            RecordingLink = null,
            Notes = null
        };
    }
}
