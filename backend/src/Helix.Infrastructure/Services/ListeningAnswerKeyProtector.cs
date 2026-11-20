using System.Security.Cryptography;
using System.Text.Json;
using Helix.Application.Contracts.Services;
using Microsoft.AspNetCore.DataProtection;

namespace Helix.Infrastructure.Services;

/// <summary>
/// Protects listening answer keys with ASP.NET Core Data Protection (encrypted and signed). On Azure App Service the
/// keys are kept under %HOME%, so a token still opens after a restart.
/// </summary>
public sealed class ListeningAnswerKeyProtector : IListeningAnswerKeyProtector
{
    /// <summary>Long enough to watch a 6-minute video several times and come back after a break.</summary>
    internal static readonly TimeSpan Lifetime = TimeSpan.FromHours(6);

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    private readonly ITimeLimitedDataProtector _protector;

    public ListeningAnswerKeyProtector(IDataProtectionProvider provider) =>
        _protector = provider.CreateProtector("Helix.Listening.AnswerKey.v1").ToTimeLimitedDataProtector();

    public string Protect(ListeningAnswerKey key) =>
        _protector.Protect(JsonSerializer.Serialize(key, Json), Lifetime);

    public ListeningAnswerKey? Unprotect(string token)
    {
        if (string.IsNullOrWhiteSpace(token)) return null;
        try
        {
            return JsonSerializer.Deserialize<ListeningAnswerKey>(_protector.Unprotect(token), Json);
        }
        catch (Exception ex) when (ex is CryptographicException or FormatException or JsonException)
        {
            return null;
        }
    }
}
