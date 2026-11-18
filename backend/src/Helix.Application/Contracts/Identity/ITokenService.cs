namespace Helix.Application.Contracts.Identity;

public interface ITokenService
{
    /// <summary>
    /// Signed access token. <paramref name="securityVersion"/> (users.security_version) is carried
    /// as the <see cref="SecurityVersionClaim"/> claim; the authentication boundary rejects a token
    /// whose version no longer matches, so ending a user's sessions also kills issued tokens.
    /// </summary>
    string GenerateAccessToken(long userId, string email, string role, int securityVersion);

    /// <summary>Claim type holding the user's security version.</summary>
    const string SecurityVersionClaim = "sv";

    string GenerateRefreshToken();

    /// <summary>
    /// SHA-256 hash (lowercase hex) of a refresh token for database storage/lookup.
    /// Refresh tokens have 64 bytes of entropy so a fast hash is sufficient and
    /// keeps the lookup indexable — a leaked DB dump must not yield live sessions.
    /// </summary>
    string HashRefreshToken(string refreshToken);

    (long UserId, string Email)? ValidateToken(string token);
}
