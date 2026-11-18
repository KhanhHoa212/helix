using Helix.Application.Contracts.Identity;

namespace Helix.Infrastructure.Identity;

public class IdentityService : IIdentityService
{
    private const int WorkFactor = 12;

    // Same work factor as real hashes, so a dummy check costs as much as a real one.
    private static readonly Lazy<string> DummyHash = new(() =>
        BCrypt.Net.BCrypt.HashPassword(Guid.NewGuid().ToString("N"), workFactor: WorkFactor));

    public bool VerifyPassword(string passwordHash, string password)
    {
        return BCrypt.Net.BCrypt.Verify(password, passwordHash);
    }

    public string HashPassword(string password)
    {
        return BCrypt.Net.BCrypt.HashPassword(password, workFactor: WorkFactor);
    }

    public void SimulatePasswordVerification(string password)
    {
        _ = BCrypt.Net.BCrypt.Verify(password, DummyHash.Value);
    }
}
