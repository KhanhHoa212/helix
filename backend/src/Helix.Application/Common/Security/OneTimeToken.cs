using System.Security.Cryptography;
using System.Text;

namespace Helix.Application.Common.Security;

/// <summary>
/// Single-use email-link tokens (account activation, password reset). The raw token only ever
/// lives in the emailed link; the database keeps its SHA-256 hash, so a leaked dump or backup
/// cannot be turned into a working link. 48 random bytes make a fast unsalted hash sufficient
/// and keep the lookup indexable.
/// </summary>
public static class OneTimeToken
{
    /// <summary>
    /// BR-03: how long an account-activation link stays valid. Every issuer uses this value, and
    /// the resend cooldown derives the issue time from it (expiry minus lifetime).
    /// </summary>
    public static readonly TimeSpan ActivationLifetime = TimeSpan.FromHours(72);

    /// <summary>A new URL-safe token (48 random bytes, 64 characters) and the hash to store.</summary>
    public static (string Raw, string Hash) Create()
    {
        var raw = Convert.ToBase64String(RandomNumberGenerator.GetBytes(48))
            .Replace('+', '-').Replace('/', '_').TrimEnd('=');
        return (raw, Hash(raw));
    }

    /// <summary>
    /// Lowercase hex SHA-256 of the token, the only form that is stored or compared. Matches
    /// <c>encode(sha256(convert_to(token, 'UTF8')), 'hex')</c> used by the hashing migration.
    /// </summary>
    public static string Hash(string token) =>
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(token ?? string.Empty))).ToLowerInvariant();
}
