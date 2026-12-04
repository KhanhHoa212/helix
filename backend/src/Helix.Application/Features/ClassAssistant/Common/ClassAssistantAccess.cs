using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Domain.Enums;

namespace Helix.Application.Features.ClassAssistant.Common;

internal static class ClassAssistantAccess
{
    /// <summary>
    /// Every assistant handler calls this first: the role comes from the server-side account, never from the
    /// controller attribute alone. Only Admin and Coordinator may use the assistant.
    /// </summary>
    public static async Task<AuthenticatedActor> RequireActorAsync(
        IApplicationDbContext context, ICurrentUserService currentUser, CancellationToken ct)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(context, currentUser, ct);
        if (actor.Role is not (UserRole.Admin or UserRole.Coordinator)) throw new ForbiddenAccessException();
        return actor;
    }
}
