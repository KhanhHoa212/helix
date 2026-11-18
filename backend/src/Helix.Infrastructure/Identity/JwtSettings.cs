using System.Globalization;
using Microsoft.Extensions.Configuration;

namespace Helix.Infrastructure.Identity;

/// <summary>
/// Access-token lifetime, validated once at startup and read the same way when tokens are
/// issued, so a bad value fails the deploy instead of the first login.
/// </summary>
internal static class JwtSettings
{
    public const string ExpiryKey = "Jwt:ExpiryInMinutes";

    /// <summary>Used only in Development when the key is absent.</summary>
    public const int DefaultAccessTokenMinutes = 15;

    /// <summary>
    /// Upper bound: revocation is immediate through the security version, but a short lifetime
    /// still limits how long a stolen token is useful if the database check is ever bypassed.
    /// </summary>
    public const int MaxAccessTokenMinutes = 60;

    public static int AccessTokenMinutes(IConfiguration configuration)
    {
        var raw = configuration[ExpiryKey];
        if (string.IsNullOrWhiteSpace(raw))
            return DefaultAccessTokenMinutes;

        if (!int.TryParse(raw, NumberStyles.None, CultureInfo.InvariantCulture, out var minutes)
            || minutes < 1 || minutes > MaxAccessTokenMinutes)
        {
            throw new InvalidOperationException(
                $"Jwt__ExpiryInMinutes must be a whole number between 1 and {MaxAccessTokenMinutes}.");
        }

        return minutes;
    }

    /// <summary>Startup check; outside Development the value must be set explicitly.</summary>
    public static void Validate(IConfiguration configuration, bool isDevelopment)
    {
        if (!isDevelopment && string.IsNullOrWhiteSpace(configuration[ExpiryKey]))
        {
            throw new InvalidOperationException(
                $"Jwt__ExpiryInMinutes is not configured for this environment (1-{MaxAccessTokenMinutes} minutes, 15 recommended).");
        }

        _ = AccessTokenMinutes(configuration);
    }
}
