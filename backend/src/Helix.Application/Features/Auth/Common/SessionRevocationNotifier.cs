using Helix.Application.Contracts.Services;
using Microsoft.Extensions.Logging;

namespace Helix.Application.Features.Auth.Common;

/// <summary>
/// Best-effort realtime signal sent after refresh tokens of a user were revoked and the change
/// committed: connected devices re-check their session (a revoked device signs out, a surviving
/// one just gets a fresh access token). A failure here must never fail the command.
/// </summary>
internal static class SessionRevocationNotifier
{
    public static async Task TryNotifyAsync(
        INotificationRealtimeService? realtime, long userId, ILogger? logger)
    {
        if (realtime is null)
        {
            return;
        }

        try
        {
            // Not tied to the request token: the revocation is already committed, so a
            // cancelled request must not skip the signal.
            await realtime.NotifySessionsRevokedAsync(userId, CancellationToken.None);
        }
        catch (Exception ex)
        {
            logger?.LogWarning(ex, "Could not push the sessions-revoked signal to user {UserId}.", userId);
        }
    }
}
