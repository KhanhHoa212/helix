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
    private readonly ICurrentUserService _currentUser;
    private readonly IFileStorageService _storage;

    public DeleteMaterialCommandHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser,
        IFileStorageService storage)
    {
        _context = context;
        _currentUser = currentUser;
        _storage = storage;
    }

    public async Task Handle(DeleteMaterialCommand request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);
        if (actor.Role != UserRole.Mentor)
        {
            throw new ForbiddenAccessException("Only mentors may delete learning materials.");
        }

        var material = await _context.Materials
            .Include(item => item.Class)
            .SingleOrDefaultAsync(
                item => item.Id == request.MaterialId,
                cancellationToken);
        if (material is null
            || material.UploadedBy != actor.Id
                && material.Class?.MentorId != actor.Id)
        {
            throw new NotFoundException(nameof(Material), request.MaterialId);
        }

        var storageKey = material.FileType == FileType.Link ? null : material.FileUrl;
        if (storageKey is not null)
        {
            var deleted = await _storage.DeleteFileAsync(storageKey, cancellationToken);
            if (!deleted)
            {
                throw new ConflictException(
                    "The stored file could not be deleted. The material was kept so the operation can be retried.");
            }
        }

        _context.Materials.Remove(material);
        await _context.SaveChangesAsync(cancellationToken);
    }
}
