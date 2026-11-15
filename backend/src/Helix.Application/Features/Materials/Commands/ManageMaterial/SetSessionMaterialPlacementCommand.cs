using FluentValidation;
using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Materials.Commands.ManageMaterial;

public record SetSessionMaterialPlacementCommand(long SessionId, long MaterialId, bool IsPostSession, bool ExpectedIsPostSession) : IRequest;
public class SetSessionMaterialPlacementCommandValidator : AbstractValidator<SetSessionMaterialPlacementCommand>
{
    public SetSessionMaterialPlacementCommandValidator()
    {
        RuleFor(x => x.SessionId).GreaterThan(0);
        RuleFor(x => x.MaterialId).GreaterThan(0);
    }
}
public class SetSessionMaterialPlacementCommandHandler(IApplicationDbContext context, ICurrentUserService user)
    : IRequestHandler<SetSessionMaterialPlacementCommand>
{
    public async Task Handle(SetSessionMaterialPlacementCommand request, CancellationToken token)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(context, user, token);
        var session = await context.Sessions.AsNoTracking().Where(s => s.Id == request.SessionId)
            .Select(s => new { s.ClassId, s.MentorId, s.Status }).SingleOrDefaultAsync(token)
            ?? throw new NotFoundException("Session", request.SessionId);
        await context.ExecuteClassScheduleAsync(session.ClassId, async locked =>
        {
            var current = await context.Sessions.AsNoTracking().Where(s => s.Id == request.SessionId)
                .Select(s => new { s.MentorId, s.Status }).SingleOrDefaultAsync(locked)
                ?? throw new NotFoundException("Session", request.SessionId);
            if (actor.Role != UserRole.Mentor || actor.Id != current.MentorId) throw new ForbiddenAccessException("Only the assigned session mentor may change material placement.");
            if (current.Status == SessionStatus.Cancelled) throw new ConflictException("A cancelled session cannot be edited.");
            var link = await context.SessionMaterials.SingleOrDefaultAsync(m => m.SessionId == request.SessionId && m.MaterialId == request.MaterialId, locked)
                ?? throw new NotFoundException("Session material", request.MaterialId);
            if (link.IsPostSession != request.ExpectedIsPostSession) throw new ConflictException("The material placement changed. Refresh and try again.");
            link.IsPostSession = request.IsPostSession;
            try { await context.SaveChangesAsync(locked); }
            catch (DbUpdateConcurrencyException exception) { throw new ConflictException("The material placement changed. Refresh and try again.", exception); }
        }, token);
    }
}
