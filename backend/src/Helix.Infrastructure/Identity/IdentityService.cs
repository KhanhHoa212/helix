using Helix.Application.Contracts.Identity;

namespace Helix.Infrastructure.Identity;

public class IdentityService : IIdentityService
{
    public bool VerifyPassword(string passwordHash, string password)
    {
        return BCrypt.Net.BCrypt.Verify(password, passwordHash);
    }

    public string HashPassword(string password)
    {
        return BCrypt.Net.BCrypt.HashPassword(password, workFactor: 12);
    }
}
