using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Materials.Commands.DetachSessionMaterial;

public class DetachSessionMaterialCommandHandler : IRequestHandler<DetachSessionMaterialCommand>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;

    public DetachSessionMaterialCommandHandler(IApplicationDbContext context, ICurrentUserService currentUser)
    {
        _context = context;
        _currentUser = currentUser;
    }

    public async Task Handle(DetachSessionMaterialCommand request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);
        var link = await _context.SessionMaterials
            .Include(item => item.Session).ThenInclude(session => session.Class)
            .SingleOrDefaultAsync(item => item.SessionId == request.SessionId && item.MaterialId == request.MaterialId, cancellationToken);
        if (link is null)
        {
            throw new NotFoundException(nameof(SessionMaterial), $"{request.SessionId}/{request.MaterialId}");
        }

        if (actor.Role != UserRole.Mentor || link.Session.MentorId != actor.Id)
        {
            throw new ForbiddenAccessException("Only the assigned mentor may detach session materials.");
        }

        if (link.Session.Status == SessionStatus.Cancelled)
        {
            throw new ConflictException("Materials cannot be changed on a cancelled session.");
        }

        _context.SessionMaterials.Remove(link);
        await _context.SaveChangesAsync(cancellationToken);
    }
}
