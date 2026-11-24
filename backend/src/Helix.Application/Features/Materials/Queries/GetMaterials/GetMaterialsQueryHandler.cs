using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Responses;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Materials.DTOs;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Materials.Queries.GetMaterials;

public class GetMaterialsQueryHandler : IRequestHandler<GetMaterialsQuery, PagedResponse<MaterialDto>>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;

    public GetMaterialsQueryHandler(IApplicationDbContext context, ICurrentUserService currentUser)
    {
        _context = context;
        _currentUser = currentUser;
    }

    public async Task<PagedResponse<MaterialDto>> Handle(GetMaterialsQuery request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);
        var authorized = actor.Role switch
        {
            UserRole.Coordinator or UserRole.Admin => await _context.Classes.AsNoTracking().AnyAsync(
                item => item.Id == request.ClassId, cancellationToken),
            UserRole.Mentor => await _context.Classes.AsNoTracking().AnyAsync(
                item => item.Id == request.ClassId && item.MentorId == actor.Id, cancellationToken),
            UserRole.Student => await _context.Enrollments.AsNoTracking().AnyAsync(
                item => item.ClassId == request.ClassId && item.StudentId == actor.Id
                    && item.Status == EnrollmentStatus.Active, cancellationToken),
            _ => false
        };

        if (!authorized)
        {
            throw new ForbiddenAccessException("The class materials are outside the user's allowed scope.");
        }

        var query = actor.Role is UserRole.Mentor or UserRole.Coordinator or UserRole.Admin
            ? _context.Materials.AsNoTracking()
                .Where(item => item.ClassId == request.ClassId || item.ClassMaterials.Any(link => link.ClassId == request.ClassId)
                    || item.SessionMaterials.Any(link => link.Session.ClassId == request.ClassId))
            : _context.Materials.AsNoTracking()
                .Where(item => item.LibraryOwnerId == null && item.ClassId == request.ClassId
                    || item.ClassMaterials.Any(link => link.ClassId == request.ClassId)
                    || item.SessionMaterials.Any(link =>
                    link.Session.ClassId == request.ClassId
                    && link.Session.Class.Enrollments.Any(enrollment =>
                        enrollment.StudentId == actor.Id && enrollment.Status == EnrollmentStatus.Active)));
        if (!string.IsNullOrWhiteSpace(request.Search))
        {
            var search = request.Search.Trim().ToLowerInvariant();
            query = query.Where(item => item.Title.ToLower().Contains(search)
                || item.Description != null && item.Description.ToLower().Contains(search));
        }
        if (request.SkillAreaId.HasValue)
            query = query.Where(item => item.SkillAreaId == request.SkillAreaId.Value);
        if (request.UnassignedOnly)
            query = query.Where(item => !item.SessionMaterials.Any(link => link.Session.ClassId == request.ClassId));

        var totalCount = await query.CountAsync(cancellationToken);
        var items = await query.OrderByDescending(item => item.CreatedAt).ThenByDescending(item => item.Id)
            .Skip((request.PageNumber - 1) * request.PageSize)
            .Take(request.PageSize)
            .Select(item => new MaterialDto(
                item.Id, item.Title, item.Description, item.FileType, item.FileSize,
                item.SkillAreaId, item.SkillArea.Name, item.Level, item.ClassId,
                item.UploadedBy, item.CreatedAt)
            {
                FolderId = item.FolderId,
                UpdatedAt = item.UpdatedAt,
                IsArchived = item.ArchivedAt != null,
                IsShared = item.LibraryOwnerId == 0,
                IsAttachedToClass = item.ClassMaterials.Any(link => link.ClassId == request.ClassId)
            })
            .ToListAsync(cancellationToken);

        return new PagedResponse<MaterialDto>
        {
            Items = items,
            PageNumber = request.PageNumber,
            PageSize = request.PageSize,
            TotalCount = totalCount
        };
    }
}
