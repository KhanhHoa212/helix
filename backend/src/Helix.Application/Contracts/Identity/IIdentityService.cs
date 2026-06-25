namespace Helix.Application.Contracts.Identity;

public interface IIdentityService
{
    Task<string?> GetUserNameAsync(string userId);

    Task<bool> IsInRoleAsync(string userId, string role);

    Task<(bool Succeeded, string UserId)> CreateUserAsync(string userName, string password);

    Task<bool> DeleteUserAsync(string userId);
}
