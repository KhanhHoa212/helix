using System.Security.Claims;
using Microsoft.AspNetCore.SignalR;

namespace Helix.API.Hubs;

/// <summary>
/// Resolves the SignalR user identifier from the authenticated claims principal.
/// Prioritizes standard ClaimTypes.NameIdentifier (and "sub" fallback), strictly validating
/// that the resolved value is a positive numeric identifier to prevent ambiguous routing.
/// </summary>
public class SignalRUserIdProvider : IUserIdProvider
{
    public string? GetUserId(HubConnectionContext connection)
    {
        var rawId = connection.User?.FindFirst(ClaimTypes.NameIdentifier)?.Value
            ?? connection.User?.FindFirst("sub")?.Value;

        if (long.TryParse(rawId, out var userId) && userId > 0)
        {
            return userId.ToString();
        }

        return null;
    }
}
