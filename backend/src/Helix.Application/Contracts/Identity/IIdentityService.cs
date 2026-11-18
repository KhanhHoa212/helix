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

    /// <summary>
    /// Does the same work as <see cref="VerifyPassword"/> against a throwaway hash. Used when there
    /// is no hash to check (unknown email, locked account) so the response time does not reveal it.
    /// </summary>
    void SimulatePasswordVerification(string password);
}
