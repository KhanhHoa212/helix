using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.ClassMessages.Common;
using Helix.Application.Features.ClassMessages.DTOs;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.ClassMessages.Queries.GetClassMessageUnreadCount;

public sealed record GetClassMessageUnreadCountQuery(long ClassId) : IRequest<ClassMessageUnreadCountDto>;

public sealed class GetClassMessageUnreadCountQueryHandler
    : IRequestHandler<GetClassMessageUnreadCountQuery, ClassMessageUnreadCountDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;

    public GetClassMessageUnreadCountQueryHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser)
    {
        _context = context;
        _currentUser = currentUser;
    }

    public async Task<ClassMessageUnreadCountDto> Handle(
        GetClassMessageUnreadCountQuery request,
        CancellationToken cancellationToken)
    {
        var actor = await Helix.Application.Common.Security.CurrentActorResolver.GetRequiredAsync(
            _context, _currentUser, cancellationToken);

        if (actor.Role == UserRole.Mentor)
        {
            var (_, classId, _, _) = await ClassMessagePolicy.EnsureMentorClassAccessAsync(
                _context, _currentUser, request.ClassId, cancellationToken);

            var mentorUnread = await _context.ClassMessages.AsNoTracking()
                .CountAsync(
                    m => m.ClassId == classId
                        && m.SenderId != actor.Id
                        && m.ReadAt == null,
                    cancellationToken);

            return new ClassMessageUnreadCountDto(mentorUnread);
        }

        var access = await ClassMessagePolicy.EnsureThreadAccessAsync(
            _context, _currentUser, request.ClassId, null, cancellationToken);

        var unread = await _context.ClassMessages.AsNoTracking()
            .CountAsync(
                m => m.ClassId == access.ClassId
                    && m.StudentId == access.TargetStudentId
                    && m.SenderId != access.Actor.Id
                    && m.ReadAt == null,
                cancellationToken);

        return new ClassMessageUnreadCountDto(unread);
    }
}
