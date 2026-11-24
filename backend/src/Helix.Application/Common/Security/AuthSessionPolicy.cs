namespace Helix.Application.Common.Security;

/// <summary>
/// Lifetime of a refresh-token session (one login and every token rotated from it).
/// Each rotation extends the session by <see cref="RefreshTokenLifetime"/>, but never past
/// <see cref="MaxSessionLifetime"/> from the original login: after that the user signs in again.
/// </summary>
public static class AuthSessionPolicy
{
    public static readonly TimeSpan RefreshTokenLifetime = TimeSpan.FromDays(7);

    public static readonly TimeSpan MaxSessionLifetime = TimeSpan.FromDays(30);

    /// <summary>
    /// Rows of a session are kept this long after the session cap, then purged. Until then a
    /// replayed rotated token is still recognised and revokes the family (reuse detection).
    /// </summary>
    public static readonly TimeSpan PurgeGracePeriod = TimeSpan.FromDays(1);

    /// <summary>
    /// Two tabs sharing one HttpOnly cookie refresh at once: the loser replays the just-rotated
    /// token. Within this window that is a benign race, not a theft.
    /// </summary>
    public static readonly TimeSpan RotationReplayGracePeriod = TimeSpan.FromSeconds(30);

    /// <summary>
    /// A rotated token replayed after the grace period but inside this window, while its
    /// successor was never used, means the client lost the refresh response (network drop):
    /// the successor is rotated again instead of treating the replay as theft.
    /// </summary>
    public static readonly TimeSpan LostResponseRecoveryWindow = TimeSpan.FromMinutes(10);

    /// <summary>Hard end of a session that starts now.</summary>
    public static DateTimeOffset SessionEnd(DateTimeOffset now) => now + MaxSessionLifetime;

    /// <summary>Expiry of a refresh token issued now inside a session ending at <paramref name="sessionEnd"/>.</summary>
    public static DateTimeOffset TokenExpiry(DateTimeOffset now, DateTimeOffset sessionEnd)
    {
        var sliding = now + RefreshTokenLifetime;
        return sliding < sessionEnd ? sliding : sessionEnd;
    }
}
