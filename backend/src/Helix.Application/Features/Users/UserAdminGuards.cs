using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Users;

/// <summary>
/// Shared guards for admin user operations: prevents self-lockout and
/// removing the last active Admin account.
/// </summary>
internal static class UserAdminGuards
{
    public static bool IsSelf(ICurrentUserService currentUser, long targetId) =>
        long.TryParse(currentUser.UserId, out var currentId) && currentId == targetId;

    public static async Task EnsureAnotherActiveAdminExistsAsync(
        IApplicationDbContext context,
        long excludedId,
        string action,
        CancellationToken cancellationToken)
    {
        var anotherActiveAdminExists = await context.Users.AnyAsync(
            u => u.Id != excludedId && u.Role == UserRole.Admin && u.Status == UserStatus.Active,
            cancellationToken);

        if (!anotherActiveAdminExists)
        {
            throw new ConflictException($"Cannot {action} the last active Admin account.");
        }
    }
}
