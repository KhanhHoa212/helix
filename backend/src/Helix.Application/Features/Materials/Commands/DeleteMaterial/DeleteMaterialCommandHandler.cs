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
            // The owner may delete the file outright: its class and session links go with it.
            await _context.ExecuteMaterialLibraryAsync(owner, async token =>
            {
                _context.SessionMaterials.RemoveRange(await _context.SessionMaterials
                    .Where(x => x.MaterialId == material.Id).ToListAsync(token));
                _context.ClassMaterials.RemoveRange(await _context.ClassMaterials
                    .Where(x => x.MaterialId == material.Id).ToListAsync(token));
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
        // The class mentor may delete a class file outright: its session and class links go with it.
        _context.SessionMaterials.RemoveRange(await _context.SessionMaterials
            .Where(link => link.MaterialId == material.Id).ToListAsync(cancellationToken));
        _context.ClassMaterials.RemoveRange(await _context.ClassMaterials
            .Where(link => link.MaterialId == material.Id).ToListAsync(cancellationToken));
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
