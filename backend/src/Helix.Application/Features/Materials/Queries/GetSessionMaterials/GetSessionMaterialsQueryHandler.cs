using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Materials.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Materials.Queries.GetSessionMaterials;

public class GetSessionMaterialsQueryHandler : IRequestHandler<GetSessionMaterialsQuery, IReadOnlyCollection<SessionMaterialDto>>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;

    public GetSessionMaterialsQueryHandler(IApplicationDbContext context, ICurrentUserService currentUser)
    {
        _context = context;
        _currentUser = currentUser;
    }

    public async Task<IReadOnlyCollection<SessionMaterialDto>> Handle(GetSessionMaterialsQuery request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);
        var session = await _context.Sessions.AsNoTracking()
            .Where(item => item.Id == request.SessionId)
            .Select(item => new
            {
                item.ClassId,
                item.MentorId,
                IsEnrolled = item.Class.Enrollments.Any(enrollment => enrollment.StudentId == actor.Id && enrollment.Status == EnrollmentStatus.Active)
            })
            .SingleOrDefaultAsync(cancellationToken);
        if (session is null)
        {
            throw new NotFoundException(nameof(Session), request.SessionId);
        }

        var canRead = actor.Role is UserRole.Coordinator or UserRole.Admin
            || (actor.Role == UserRole.Mentor && session.MentorId == actor.Id)
            || (actor.Role == UserRole.Student && session.IsEnrolled);
        if (!canRead)
        {
            throw new ForbiddenAccessException("You cannot access materials for this session.");
        }

        return await _context.SessionMaterials.AsNoTracking()
            .Where(item => item.SessionId == request.SessionId)
            .OrderBy(item => item.DisplayOrder).ThenBy(item => item.MaterialId)
            .Select(item => new SessionMaterialDto(
                new MaterialDto(
                    item.Material.Id, item.Material.Title, item.Material.Description, item.Material.FileType,
                    item.Material.FileSize, item.Material.SkillAreaId, item.Material.SkillArea.Name,
                    item.Material.Level, item.Material.ClassId, item.Material.UploadedBy, item.Material.CreatedAt)
                {
                    UpdatedAt = item.Material.UpdatedAt,
                    IsArchived = item.Material.ArchivedAt != null,
                    IsShared = item.Material.LibraryOwnerId == 0
                },
                item.DisplayOrder,
                item.AttachedAt)
            { IsPostSession = item.IsPostSession })
            .ToListAsync(cancellationToken);
    }
}
