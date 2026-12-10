using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Responses;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Sessions.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Sessions.Queries.GetSessions;

public class GetSessionsQueryHandler : IRequestHandler<GetSessionsQuery, PagedResponse<SessionDto>>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IDateTimeService _clock;

    public GetSessionsQueryHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser,
        IDateTimeService clock)
    {
        _context = context;
        _currentUser = currentUser;
        _clock = clock;
    }

    public async Task<PagedResponse<SessionDto>> Handle(
        GetSessionsQuery request,
        CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);
        var query = _context.Sessions.AsNoTracking();

        query = SessionReadScope.Apply(query, actor);

        if (request.ClassId.HasValue)
        {
            query = query.Where(session => session.ClassId == request.ClassId.Value);
        }

        if (request.CourseId.HasValue)
        {
            query = query.Where(session => session.Class.CourseId == request.CourseId.Value);
        }

        if (request.ProgramId.HasValue)
        {
            query = query.Where(session => session.Class.Course.ProgramId == request.ProgramId.Value);
        }

        if (request.MentorId.HasValue)
        {
            query = query.Where(session => session.MentorId == request.MentorId.Value);
        }

        if (request.FromDate.HasValue)
        {
            query = query.Where(session => session.SessionDate >= request.FromDate.Value);
        }

        if (request.ToDate.HasValue)
        {
            query = query.Where(session => session.SessionDate <= request.ToDate.Value);
        }

        if (request.Status.HasValue)
        {
            query = query.Where(session => session.Status == request.Status.Value);
        }

        if (request.ExcludeCancelled)
        {
            query = query.Where(session => session.Status != SessionStatus.Cancelled);
        }

        if (request.NotStartedOnly)
        {
            var localNow = SessionJoinWindow.LocalNow(_clock.UtcNow);
            var today = DateOnly.FromDateTime(localNow);
            var time = TimeOnly.FromDateTime(localNow);
            query = query.Where(session => session.SessionDate > today
                || (session.SessionDate == today && session.StartTime >= time));
        }

        if (request.NotEndedOnly)
        {
            var localNow = SessionJoinWindow.LocalNow(_clock.UtcNow);
            var today = DateOnly.FromDateTime(localNow);
            var time = TimeOnly.FromDateTime(localNow);
            query = query.Where(session => session.SessionDate > today
                || (session.SessionDate == today && session.EndTime > time));
        }

        var totalCount = await query.CountAsync(cancellationToken);
        var items = await query
            .OrderBy(session => session.SessionDate)
            .ThenBy(session => session.StartTime)
            .ThenBy(session => session.Id)
            .Skip((request.PageNumber - 1) * request.PageSize)
            .Take(request.PageSize)
            .Select(session => new SessionDto(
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
                session.Title,
                session.SessionMaterials.Count,
                session.Assignments.Count(a => actor.Role != UserRole.Student || a.Status != AssignmentStatus.Draft),
                session.Status == SessionStatus.Cancelled ? null : _context.Sessions.Count(previous =>
                    previous.ClassId == session.ClassId && previous.Status != SessionStatus.Cancelled
                    && (previous.SessionDate < session.SessionDate
                        || previous.SessionDate == session.SessionDate && previous.StartTime < session.StartTime
                        || previous.SessionDate == session.SessionDate && previous.StartTime == session.StartTime && previous.Id <= session.Id))))
            .ToListAsync(cancellationToken);

        items = items.Select(item =>
        {
            var hasMeetingLink = item.Status != SessionStatus.Cancelled
                && !string.IsNullOrWhiteSpace(item.MeetingLink);

            if (actor.Role != UserRole.Student)
            {
                return item with { HasMeetingLink = hasMeetingLink };
            }

            return item with
            {
                MeetingLink = hasMeetingLink ? item.MeetingLink : null,
                HasMeetingLink = hasMeetingLink,
                RecordingLink = null,
                Notes = null
            };
        }).ToList();

        return new PagedResponse<SessionDto>
        {
            Items = items,
            PageNumber = request.PageNumber,
            PageSize = request.PageSize,
            TotalCount = totalCount
        };
    }
}
