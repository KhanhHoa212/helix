using Helix.Application.Common.Responses;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Materials.DTOs;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Materials.Queries.GetMaterialLibrary;

public class GetMaterialLibraryQueryHandler(IApplicationDbContext context, ICurrentUserService currentUser)
    : IRequestHandler<GetMaterialLibraryQuery, MaterialLibraryDto>
{
    public async Task<MaterialLibraryDto> Handle(GetMaterialLibraryQuery request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(context, currentUser, cancellationToken);
        var owner = MaterialLibraryAccess.Owner(actor, request.Shared, write: false);
        await MaterialLibraryAccess.RequireFolderAsync(context, request.FolderId, owner, cancellationToken);
        var breadcrumbs = new List<MaterialFolderDto>();
        var parent = request.FolderId;
        var visited = new HashSet<long>();
        while (parent.HasValue && visited.Add(parent.Value))
        {
            var folder = await context.MaterialFolders.AsNoTracking()
                .Where(x => x.Id == parent && x.LibraryOwnerId == owner)
                .Select(x => new MaterialFolderDto(x.Id, x.Name, x.ParentId)).SingleAsync(cancellationToken);
            breadcrumbs.Insert(0, folder);
            parent = folder.ParentId;
        }
        var folders = context.MaterialFolders.AsNoTracking()
            .Where(x => x.LibraryOwnerId == owner && x.ParentId == request.FolderId);
        var files = context.Materials.AsNoTracking()
            .Where(x => x.LibraryOwnerId == owner && x.FolderId == request.FolderId);
        return new MaterialLibraryDto(breadcrumbs,
            new PagedResponse<MaterialFolderDto>
            {
                TotalCount = await folders.CountAsync(cancellationToken), PageNumber = request.FolderPage, PageSize = request.PageSize,
                Items = await folders.OrderBy(x => x.NormalizedName).ThenBy(x => x.Id)
                    .Skip((request.FolderPage - 1) * request.PageSize).Take(request.PageSize)
                    .Select(x => new MaterialFolderDto(x.Id, x.Name, x.ParentId)).ToListAsync(cancellationToken)
            },
            new PagedResponse<MaterialDto>
            {
                TotalCount = await files.CountAsync(cancellationToken), PageNumber = request.FilePage, PageSize = request.PageSize,
                Items = await files.OrderBy(x => x.NormalizedName).ThenBy(x => x.Id)
                    .Skip((request.FilePage - 1) * request.PageSize).Take(request.PageSize)
                    .Select(x => new MaterialDto(x.Id, x.Title, x.Description, x.FileType, x.FileSize,
                        x.SkillAreaId, x.SkillArea.Name, x.Level, x.ClassId, x.UploadedBy, x.CreatedAt)
                        { FolderId = x.FolderId, IsShared = x.LibraryOwnerId == 0 }).ToListAsync(cancellationToken)
            });
    }
}
