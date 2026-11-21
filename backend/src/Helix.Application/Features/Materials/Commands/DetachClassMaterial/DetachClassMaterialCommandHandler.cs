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

        // Removing a file from a class removes every way it reaches that class: the class link
        // and its links in this class's sessions. The original file is never touched.
        var link = await context.ClassMaterials.SingleOrDefaultAsync(
            x => x.ClassId == request.ClassId && x.MaterialId == request.MaterialId, cancellationToken);
        var sessionLinks = await context.SessionMaterials
            .Where(x => x.MaterialId == request.MaterialId && x.Session.ClassId == request.ClassId)
            .ToListAsync(cancellationToken);
        if (link is null && sessionLinks.Count == 0)
            throw new NotFoundException(nameof(ClassMaterial), $"{request.ClassId}/{request.MaterialId}");

        if (link is not null) context.ClassMaterials.Remove(link);
        context.SessionMaterials.RemoveRange(sessionLinks);
        await context.SaveChangesAsync(cancellationToken);
    }
}
