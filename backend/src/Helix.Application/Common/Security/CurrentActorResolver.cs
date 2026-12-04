using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Common.Security;

public sealed record AuthenticatedActor(long Id, UserRole Role, UserStatus Status, string FullName = "");

/// <summary>
/// The JWT validator already reads the account (status, role, security version) on every
/// authenticated request. It leaves that row here so <see cref="CurrentActorResolver"/> does not
/// read the same user a second time within the request. Revocation stays immediate: the
/// snapshot is milliseconds old and never outlives the request.
/// </summary>
public static class ValidatedActor
{
    public const string HttpItemKey = "Helix.ValidatedActor";
}

public static class CurrentActorResolver
{
    public static async Task<AuthenticatedActor> GetRequiredAsync(
        IApplicationDbContext context,
        ICurrentUserService currentUser,
        CancellationToken cancellationToken)
    {
        if (!currentUser.IsAuthenticated || !long.TryParse(currentUser.UserId, out var actorId))
        {
            throw new UnauthorizedAccessException("A valid authenticated user is required.");
        }

        // Reuse the row the JWT validator read for this request; query only when there is none
        // (background work, tests, WebSocket traffic).
        var actor = currentUser.ValidatedActor is { } validated && validated.Id == actorId
            ? validated
            : await context.Users
                .AsNoTracking()
                .Where(user => user.Id == actorId)
                .Select(user => new AuthenticatedActor(user.Id, user.Role, user.Status, user.FullName))
                .SingleOrDefaultAsync(cancellationToken);

        if (actor is null)
        {
            throw new UnauthorizedAccessException("The authenticated user no longer exists.");
        }

        if (actor.Status != UserStatus.Active)
        {
            throw new ForbiddenAccessException("The authenticated user is not active.");
        }

        return actor;
    }

    /// <summary>
    /// The signed-in student's id: an active student account, or <see cref="ForbiddenAccessException"/>; a missing account is
    /// <see cref="NotFoundException"/>. Uses the row the JWT validator read for this request, so a student screen does not read
    /// the same user again; without one (tests, background work) it reads it.
    /// </summary>
    public static async Task<long> ActiveStudentIdAsync(
        IApplicationDbContext context,
        ICurrentUserService currentUser,
        CancellationToken cancellationToken)
    {
        if (!currentUser.IsAuthenticated || !long.TryParse(currentUser.UserId, out var studentId))
        {
            throw new UnauthorizedAccessException();
        }

        var account = currentUser.ValidatedActor is { } validated && validated.Id == studentId
            ? validated
            : await context.Users.AsNoTracking()
                .Where(user => user.Id == studentId)
                .Select(user => new AuthenticatedActor(user.Id, user.Role, user.Status, ""))
                .FirstOrDefaultAsync(cancellationToken)
              ?? throw new NotFoundException("Student account not found.");

        if (account.Role != UserRole.Student || account.Status != UserStatus.Active)
        {
            throw new ForbiddenAccessException();
        }

        return studentId;
    }
}
