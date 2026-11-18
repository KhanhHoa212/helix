using System.Text.RegularExpressions;
using Helix.Application.Common.Security;

namespace Helix.UnitTests.TestSupport;

/// <summary>
/// Activation and reset tokens are stored hashed: the email carries the raw token, the user row
/// only its SHA-256. These checks prove both halves without knowing the random token.
/// </summary>
public static partial class OneTimeTokenAssert
{
    [GeneratedRegex("[A-Za-z0-9_-]{40,}")]
    private static partial Regex TokenLike();

    /// <summary>Non-throwing form for Moq matchers: the body holds the raw token of this hash.</summary>
    public static bool Carries(string? storedHash, string body) =>
        storedHash is not null && !body.Contains(storedHash)
        && TokenLike().Matches(body).Any(match => OneTimeToken.Hash(match.Value) == storedHash);

    /// <summary>
    /// The stored value is a hash, never appears in the email, and the email contains the raw
    /// token it was made from. Returns that raw token.
    /// </summary>
    public static string EmailCarriesRawTokenFor(string? storedHash, string body)
    {
        Assert.False(string.IsNullOrWhiteSpace(storedHash));
        Assert.Matches("^[0-9a-f]{64}$", storedHash);
        Assert.DoesNotContain(storedHash!, body);

        var raw = TokenLike().Matches(body).Select(match => match.Value)
            .FirstOrDefault(candidate => OneTimeToken.Hash(candidate) == storedHash);
        Assert.NotNull(raw);
        return raw!;
    }
}
