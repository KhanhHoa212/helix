using System.Security.Claims;
using Helix.Application.Contracts.Persistence;
using Helix.Domain.Enums;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace Helix.Infrastructure.Identity;

/// <summary>Revokes stale access-token privileges at the authentication boundary.</summary>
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
            .Select(user => new { user.Role, user.Status })
            .SingleOrDefaultAsync(context.HttpContext.RequestAborted);
        if (account is null || account.Status != UserStatus.Active)
        {
            context.Fail("The account is no longer active.");
            return;
        }

        // Require refresh after a role change; never retain additional roles from an old JWT.
        var roles = principal!.FindAll(ClaimTypes.Role).Concat(principal.FindAll("role"))
            .Select(claim => claim.Value.Replace("_", "", StringComparison.Ordinal))
            .Distinct(StringComparer.OrdinalIgnoreCase).ToList();
        if (roles.Count != 1 || !string.Equals(roles[0], account.Role.ToString(), StringComparison.OrdinalIgnoreCase))
            context.Fail("The account role changed. Refresh the authenticated session.");
    }
}
