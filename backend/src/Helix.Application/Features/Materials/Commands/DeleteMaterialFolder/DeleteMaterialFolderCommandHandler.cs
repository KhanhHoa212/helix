using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Domain.Entities;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Materials.Commands.DeleteMaterialFolder;

public class DeleteMaterialFolderCommandHandler(IApplicationDbContext context, ICurrentUserService currentUser)
    : IRequestHandler<DeleteMaterialFolderCommand>
{
    public async Task Handle(DeleteMaterialFolderCommand request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(context, currentUser, cancellationToken);
        var owner = MaterialLibraryAccess.Owner(actor, request.Shared, write: true);
        await context.ExecuteMaterialLibraryAsync(owner, async token =>
        {
            var folder = await context.MaterialFolders.SingleOrDefaultAsync(
                x => x.Id == request.FolderId && x.LibraryOwnerId == owner, token)
                ?? throw new NotFoundException(nameof(MaterialFolder), request.FolderId);

            if (await context.MaterialFolders.AnyAsync(x => x.ParentId == folder.Id, token)
                || await context.Materials.AnyAsync(x => x.FolderId == folder.Id, token))
                throw new ConflictException("Move or remove the contents before deleting this folder.");

            context.MaterialFolders.Remove(folder);
            await context.SaveChangesAsync(token);
        }, cancellationToken);
    }
}
