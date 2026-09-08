namespace Helix.Application.Contracts.Identity;

public interface ITokenService
{
    string GenerateAccessToken(long userId, string email, string role);

    string GenerateRefreshToken();

    (long UserId, string Email)? ValidateToken(string token);
}
