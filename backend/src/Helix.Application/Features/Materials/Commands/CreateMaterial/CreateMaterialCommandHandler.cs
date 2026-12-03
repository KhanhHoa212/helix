using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Materials.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Materials.Commands.CreateMaterial;

public class CreateMaterialCommandHandler : IRequestHandler<CreateMaterialCommand, MaterialDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IFileStorageService _storage;
    private readonly IAppNotificationPublisher? _publisher;

    public CreateMaterialCommandHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser,
        IFileStorageService storage,
        IAppNotificationPublisher? publisher = null)
    {
        _context = context;
        _currentUser = currentUser;
        _storage = storage;
        _publisher = publisher;
    }

    public async Task<MaterialDto> Handle(CreateMaterialCommand request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);
        if (!request.ClassId.HasValue)
            return await MaterialLibraryUpload.CreateAsync(_context, _storage, actor, request, _publisher, cancellationToken);
        // The class check and the material's skill in one read: no row means no class, no skill id means no skill.
        var classInfo = await (
                from item in _context.Classes.AsNoTracking()
                where item.Id == request.ClassId
                from skill in _context.SkillAreas.AsNoTracking().Where(s => s.Id == request.SkillAreaId).DefaultIfEmpty()
                select new { item.MentorId, SkillId = skill == null ? (int?)null : skill.Id, SkillName = skill == null ? null : skill.Name })
            .SingleOrDefaultAsync(cancellationToken);

        if (classInfo is null)
        {
            throw new NotFoundException(nameof(Class), request.ClassId.Value);
        }

        if (actor.Role != UserRole.Mentor || classInfo.MentorId != actor.Id)
        {
            throw new ForbiddenAccessException("Only the assigned mentor may add class materials.");
        }

        if (classInfo.SkillId is not { } skillId)
        {
            throw new NotFoundException(nameof(SkillArea), request.SkillAreaId);
        }

        // Class uploads reuse the private library and persist only a class link.
        return await MaterialLibraryUpload.CreateAsync(_context, _storage, actor, request, _publisher, cancellationToken,
            new SkillArea { Id = skillId, Name = classInfo.SkillName ?? "" });
    }
}
