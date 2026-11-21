using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Materials.Commands.DeleteMaterial;

public class DeleteMaterialCommandHandler : IRequestHandler<DeleteMaterialCommand>
{
    private readonly IApplicationDbContext _context;
    private readonly IAuditScope? _auditScope;
    private readonly ICurrentUserService _currentUser;

    public DeleteMaterialCommandHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser,
        IAuditScope? auditScope = null)
    {
        _context = context;
        _auditScope = auditScope;
        _currentUser = currentUser;
    }

    public async Task Handle(DeleteMaterialCommand request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);
        if (actor.Role is not (UserRole.Mentor or UserRole.Coordinator))
        {
            throw new ForbiddenAccessException("Only mentors or coordinators may delete learning materials.");
        }

        var material = await _context.Materials
            .Include(item => item.Class)
            .SingleOrDefaultAsync(
                item => item.Id == request.MaterialId,
                cancellationToken);
        if (material is not null && material.LibraryOwnerId.HasValue)
        {
            var owner = MaterialLibraryAccess.Owner(actor, material.LibraryOwnerId == 0, write: true);
            if (owner != material.LibraryOwnerId)
                throw new NotFoundException(nameof(Material), request.MaterialId);
            // Preserve any resource already used by a class/session. Detach is a separate operation.
            await _context.ExecuteMaterialLibraryAsync(owner, async token =>
            {
                if (await _context.SessionMaterials.AnyAsync(x => x.MaterialId == material.Id, token)
                    || await _context.ClassMaterials.AnyAsync(x => x.MaterialId == material.Id, token))
                    throw new ConflictException("This file is used by a class or session. Remove its links before deleting it.");
                if (material.FileType != FileType.Link)
                    _context.AssignmentFileDeletions.Add(new AssignmentFileDeletion
                    { StorageKey = material.FileUrl, RetryAt = DateTimeOffset.UtcNow });
                _auditScope?.Enrich(null, $"Library material \"{material.Title}\" ({material.FileType}) deleted with its stored file.");
                _context.Materials.Remove(material);
                await _context.SaveChangesAsync(token);
            }, cancellationToken);
            return;
        }
        if (actor.Role != UserRole.Mentor || material is null
            || material.UploadedBy != actor.Id
                && material.Class?.MentorId != actor.Id)
        {
            throw new NotFoundException(nameof(Material), request.MaterialId);
        }

        // Persist cleanup and metadata deletion atomically. Never delete the object
        // before the database confirms the material removal.
        if (await _context.SessionMaterials.AnyAsync(link => link.MaterialId == material.Id, cancellationToken))
            throw new ConflictException("This material is used by a session. Archive it to preserve its learning history.");
        if (material.FileType != FileType.Link)
        {
            _context.AssignmentFileDeletions.Add(new AssignmentFileDeletion
            { StorageKey = material.FileUrl, RetryAt = DateTimeOffset.UtcNow });
        }

        _auditScope?.Enrich(null, $"Material \"{material.Title}\" ({material.FileType}) of class #{material.ClassId} deleted with its stored file.");
        _context.Materials.Remove(material);
        await _context.SaveChangesAsync(cancellationToken);
    }
}
