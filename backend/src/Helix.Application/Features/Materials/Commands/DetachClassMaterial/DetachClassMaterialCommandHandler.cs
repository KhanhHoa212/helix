using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Materials.Commands.DetachClassMaterial;

public class DetachClassMaterialCommandHandler(IApplicationDbContext context, ICurrentUserService currentUser)
    : IRequestHandler<DetachClassMaterialCommand>
{
    public async Task Handle(DetachClassMaterialCommand request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(context, currentUser, cancellationToken);
        if (actor.Role != UserRole.Mentor || !await context.Classes.AsNoTracking().AnyAsync(
                x => x.Id == request.ClassId && x.MentorId == actor.Id, cancellationToken))
            throw new ForbiddenAccessException("Only the assigned mentor may detach class materials.");

        var link = await context.ClassMaterials.SingleOrDefaultAsync(
            x => x.ClassId == request.ClassId && x.MaterialId == request.MaterialId, cancellationToken)
            ?? throw new NotFoundException(nameof(ClassMaterial), $"{request.ClassId}/{request.MaterialId}");

        // A class link is independent of the original file and any session links.
        context.ClassMaterials.Remove(link);
        await context.SaveChangesAsync(cancellationToken);
    }
}
