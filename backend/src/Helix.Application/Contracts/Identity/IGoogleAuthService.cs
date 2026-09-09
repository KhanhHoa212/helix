namespace Helix.Application.Contracts.Identity;

public record GoogleUserInfo(
    string GoogleId,
    string Email,
    string FullName,
    string? AvatarUrl
);

public interface IGoogleAuthService
{
    Task<GoogleUserInfo?> ValidateIdTokenAsync(string idToken, CancellationToken cancellationToken = default);
}
