using System.Security.Claims;
using Helix.Shared.Constants;
using Microsoft.AspNetCore.Authentication;

namespace Helix.Infrastructure.Identity;

/// <summary>
/// Normalizes role claims on incoming authenticated principals so that both canonical PascalCase
/// ("Coordinator", "Admin") and legacy/database lowercase ("coordinator", "admin") match authorization requirements.
/// </summary>
public class RoleClaimsTransformation : IClaimsTransformation
{
    public Task<ClaimsPrincipal> TransformAsync(ClaimsPrincipal principal)
    {
        var identity = principal.Identity as ClaimsIdentity;
        if (identity == null || !identity.IsAuthenticated)
        {
            return Task.FromResult(principal);
        }

        var roleClaims = identity.FindAll(ClaimTypes.Role)
            .Concat(identity.FindAll("role"))
            .Select(c => c.Value)
            .Distinct()
            .ToList();

        foreach (var val in roleClaims)
        {
            var canonicalRole = val.ToLowerInvariant() switch
            {
                "coordinator" => Roles.Coordinator,
                "admin" => Roles.Admin,
                "mentor" => Roles.Mentor,
                "student" => Roles.Student,
                "hope_school_representative" or "hopeschoolrepresentative" => Roles.HopeSchoolRepresentative,
                _ => null
            };

            if (canonicalRole != null)
            {
                if (!identity.HasClaim(ClaimTypes.Role, canonicalRole))
                {
                    identity.AddClaim(new Claim(ClaimTypes.Role, canonicalRole));
                }
                if (!identity.HasClaim(ClaimTypes.Role, canonicalRole.ToLowerInvariant()))
                {
                    identity.AddClaim(new Claim(ClaimTypes.Role, canonicalRole.ToLowerInvariant()));
                }
            }
        }

        return Task.FromResult(principal);
    }
}
