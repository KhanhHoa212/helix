using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Materials.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Materials.Queries.GetClassSessionMaterials;

public class GetClassSessionMaterialsQueryHandler
    : IRequestHandler<GetClassSessionMaterialsQuery, IReadOnlyCollection<ClassSessionMaterialDto>>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;

    public GetClassSessionMaterialsQueryHandler(IApplicationDbContext context, ICurrentUserService currentUser)
    {
        _context = context;
        _currentUser = currentUser;
    }

    public async Task<IReadOnlyCollection<ClassSessionMaterialDto>> Handle(
        GetClassSessionMaterialsQuery request,
        CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);
        var isPrivileged = actor.Role is UserRole.Coordinator or UserRole.Admin;
        var isMentor = actor.Role == UserRole.Mentor;
        var isStudent = actor.Role == UserRole.Student;

        var classAccess = await _context.Classes.AsNoTracking()
            .Where(item => item.Id == request.ClassId)
            .Select(item => new
            {
                CanRead = isPrivileged
                    || (isMentor && (item.MentorId == actor.Id
                        || item.Sessions.Any(session => session.MentorId == actor.Id)))
                    || (isStudent && item.Enrollments.Any(enrollment =>
                        enrollment.StudentId == actor.Id && enrollment.Status == EnrollmentStatus.Active)),
                Materials = item.Sessions
                    .Where(session => session.Status != SessionStatus.Cancelled
                        && (isPrivileged
                            || (isMentor && (item.MentorId == actor.Id || session.MentorId == actor.Id))
                            || (isStudent && item.Enrollments.Any(enrollment =>
                                enrollment.StudentId == actor.Id && enrollment.Status == EnrollmentStatus.Active))))
                    .SelectMany(session => session.SessionMaterials)
                    .OrderBy(sm => sm.Session.SessionDate)
                    .ThenBy(sm => sm.Session.StartTime)
                    .ThenBy(sm => sm.SessionId)
                    .ThenBy(sm => sm.DisplayOrder)
                    .ThenBy(sm => sm.MaterialId)
                    .Select(sm => new ClassSessionMaterialDto(
                        sm.SessionId,
                        new MaterialDto(
                            sm.Material.Id, sm.Material.Title, sm.Material.Description, sm.Material.FileType,
                            sm.Material.FileSize, sm.Material.SkillAreaId, sm.Material.SkillArea.Name,
                            sm.Material.Level, sm.Material.ClassId, sm.Material.UploadedBy, sm.Material.CreatedAt)
                        {
                            UpdatedAt = sm.Material.UpdatedAt,
                            IsArchived = sm.Material.ArchivedAt != null,
                            IsShared = sm.Material.LibraryOwnerId == 0
                        },
                        sm.DisplayOrder,
                        sm.AttachedAt)
                    { IsPostSession = sm.IsPostSession })
                    .ToList()
            })
            .SingleOrDefaultAsync(cancellationToken);

        if (classAccess is null)
        {
            throw new NotFoundException(nameof(Class), request.ClassId);
        }

        if (!classAccess.CanRead)
        {
            throw new ForbiddenAccessException("You cannot access materials for this class.");
        }

        return classAccess.Materials;
    }
}
