namespace Helix.Application.Contracts.Identity;

public interface ITokenService
{
    string GenerateAccessToken(long userId, string email, string role);

    string GenerateRefreshToken();

    /// <summary>
    /// SHA-256 hash (lowercase hex) of a refresh token for database storage/lookup.
    /// Refresh tokens have 64 bytes of entropy so a fast hash is sufficient and
    /// keeps the lookup indexable — a leaked DB dump must not yield live sessions.
    /// </summary>
    string HashRefreshToken(string refreshToken);

    (long UserId, string Email)? ValidateToken(string token);
}
