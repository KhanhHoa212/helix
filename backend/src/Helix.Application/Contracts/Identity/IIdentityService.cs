namespace Helix.Application.Contracts.Identity;

public interface IIdentityService
{
    /// <summary>
    /// Verifies a plaintext password against a stored hash.
    /// </summary>
    bool VerifyPassword(string passwordHash, string password);

    /// <summary>
    /// Hashes a plaintext password for storage.
    /// </summary>
    string HashPassword(string password);
}
