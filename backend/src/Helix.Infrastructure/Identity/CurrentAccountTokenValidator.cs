using System.Security.Claims;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Identity;
using Helix.Application.Contracts.Persistence;
using Helix.Domain.Enums;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace Helix.Infrastructure.Identity;

/// <summary>
/// Revokes stale access-token privileges at the authentication boundary: the account must still
/// be Active, hold the token's role, and have the token's security version. The version moves on
/// password reset, logout and deactivation, so an access token issued before any of them stops
/// working at once instead of living until it expires; a role change fails the role check.
/// </summary>
internal static class CurrentAccountTokenValidator
{
    public static async Task ValidateAsync(TokenValidatedContext context)
    {
        var principal = context.Principal;
        if (!long.TryParse(principal?.FindFirstValue(ClaimTypes.NameIdentifier)
                ?? principal?.FindFirstValue("sub"), out var userId))
        {
            context.Fail("A valid account is required.");
            return;
        }

        var db = context.HttpContext.RequestServices.GetRequiredService<IApplicationDbContext>();
        var account = await db.Users.AsNoTracking()
            .Where(user => user.Id == userId)
            .Select(user => new { user.Id, user.Role, user.Status, user.SecurityVersion, user.FullName })
            .SingleOrDefaultAsync(context.HttpContext.RequestAborted);
        if (account is null || account.Status != UserStatus.Active)
        {
            context.Fail("The account is no longer active.");
            return;
        }

        // Tokens issued before the claim existed have none: they fail once and the client
        // refreshes, receiving a token with the current version.
        if (!int.TryParse(principal!.FindFirstValue(ITokenService.SecurityVersionClaim),
                System.Globalization.NumberStyles.None, System.Globalization.CultureInfo.InvariantCulture,
                out var tokenVersion)
            || tokenVersion != account.SecurityVersion)
        {
            context.Fail("The session has ended. Refresh the authenticated session.");
            return;
        }

        // Require refresh after a role change; never retain additional roles from an old JWT.
        var roles = principal!.FindAll(ClaimTypes.Role).Concat(principal.FindAll("role"))
            .Select(claim => claim.Value.Replace("_", "", StringComparison.Ordinal))
            .Distinct(StringComparer.OrdinalIgnoreCase).ToList();
        if (roles.Count != 1 || !string.Equals(roles[0], account.Role.ToString(), StringComparison.OrdinalIgnoreCase))
        {
            context.Fail("The account role changed. Refresh the authenticated session.");
            return;
        }

        // Hand the row to CurrentActorResolver so handlers do not read the same user again.
        context.HttpContext.Items[ValidatedActor.HttpItemKey] =
            new AuthenticatedActor(account.Id, account.Role, account.Status, account.FullName);
    }
}
