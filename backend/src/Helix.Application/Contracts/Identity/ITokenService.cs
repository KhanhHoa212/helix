namespace Helix.Application.Contracts.Identity;

public interface ITokenService
{
    string GenerateAccessToken(string userId, string email, IEnumerable<string> roles);

    string GenerateRefreshToken();

    (string UserId, string Email)? ValidateToken(string token);
}
