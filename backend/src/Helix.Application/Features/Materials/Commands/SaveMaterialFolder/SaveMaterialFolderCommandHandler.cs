using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Domain.Entities;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Materials.Commands.SaveMaterialFolder;

public class SaveMaterialFolderCommandHandler(IApplicationDbContext context, ICurrentUserService currentUser)
    : IRequestHandler<SaveMaterialFolderCommand, long>
{
    public async Task<long> Handle(SaveMaterialFolderCommand request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(context, currentUser, cancellationToken);
        var owner = MaterialLibraryAccess.Owner(actor, request.Shared, write: true);
        long result = 0;
        await context.ExecuteMaterialLibraryAsync(owner, async token =>
        {
            await MaterialLibraryAccess.RequireFolderAsync(context, request.ParentId, owner, token);
            var parentId = request.ParentId;
            var visited = new HashSet<long>();
            while (parentId.HasValue)
            {
                if (parentId == request.Id || !visited.Add(parentId.Value))
                    throw new ConflictException("A folder cannot be moved into itself or its descendants.");
                parentId = await context.MaterialFolders.AsNoTracking().Where(x => x.Id == parentId)
                    .Select(x => x.ParentId).SingleAsync(token);
            }
            var normalized = MaterialLibraryAccess.NormalizeName(request.Name);
            if (await context.MaterialFolders.AnyAsync(x => x.LibraryOwnerId == owner && x.ParentId == request.ParentId
                    && x.NormalizedName == normalized && x.Id != request.Id, token))
                throw new ConflictException("A folder with this name already exists here.");
            MaterialFolder folder;
            if (request.Id.HasValue)
                folder = await context.MaterialFolders.SingleOrDefaultAsync(x => x.Id == request.Id && x.LibraryOwnerId == owner, token)
                    ?? throw new NotFoundException(nameof(MaterialFolder), request.Id.Value);
            else
            {
                folder = new MaterialFolder { LibraryOwnerId = owner, CreatedBy = actor.Id };
                context.MaterialFolders.Add(folder);
            }
            folder.Name = request.Name.Trim();
            folder.NormalizedName = normalized;
            folder.ParentId = request.ParentId;
            await context.SaveChangesAsync(token);
            result = folder.Id;
        }, cancellationToken);
        return result;
    }
}
