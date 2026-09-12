using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Materials.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Materials.Commands.AttachSessionMaterial;

public class AttachSessionMaterialCommandHandler : IRequestHandler<AttachSessionMaterialCommand, SessionMaterialDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;

    public AttachSessionMaterialCommandHandler(IApplicationDbContext context, ICurrentUserService currentUser)
    {
        _context = context;
        _currentUser = currentUser;
    }

    public async Task<SessionMaterialDto> Handle(AttachSessionMaterialCommand request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);
        var session = await _context.Sessions.AsNoTracking()
            .Where(item => item.Id == request.SessionId)
            .Select(item => new { item.ClassId, item.Status, item.MentorId })
            .SingleOrDefaultAsync(cancellationToken);
        if (session is null)
        {
            throw new NotFoundException(nameof(Session), request.SessionId);
        }

        if (actor.Role != UserRole.Mentor || session.MentorId != actor.Id)
        {
            throw new ForbiddenAccessException("Only the assigned mentor may attach session materials.");
        }

        if (session.Status == SessionStatus.Cancelled)
        {
            throw new ConflictException("Materials cannot be attached to a cancelled session.");
        }

        var material = await _context.Materials.AsNoTracking()
            .Include(item => item.SkillArea)
            .SingleOrDefaultAsync(item => item.Id == request.MaterialId, cancellationToken);
        if (material is null)
        {
            throw new NotFoundException(nameof(Material), request.MaterialId);
        }

        if (material.ClassId != session.ClassId)
        {
            throw new ConflictException("The material and session must belong to the same class.");
        }

        var exists = await _context.SessionMaterials.AsNoTracking().AnyAsync(
            item => item.SessionId == request.SessionId && item.MaterialId == request.MaterialId,
            cancellationToken);
        if (exists)
        {
            throw new ConflictException("The material is already attached to this session.");
        }

        var link = new SessionMaterial
        {
            SessionId = request.SessionId,
            MaterialId = request.MaterialId,
            DisplayOrder = request.DisplayOrder,
            AttachedBy = actor.Id
        };
        _context.SessionMaterials.Add(link);
        try
        {
            await _context.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException exception)
        {
            throw new ConflictException("The material was already attached by another request.", exception);
        }

        var dto = new MaterialDto(
            material.Id, material.Title, material.Description, material.FileType, material.FileSize,
            material.SkillAreaId, material.SkillArea.Name, material.Level, material.ClassId!.Value,
            material.UploadedBy, material.CreatedAt);
        return new SessionMaterialDto(dto, link.DisplayOrder, link.AttachedAt);
    }
}
