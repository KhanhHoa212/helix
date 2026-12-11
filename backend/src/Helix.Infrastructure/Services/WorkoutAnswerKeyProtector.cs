using System.Security.Cryptography;
using System.Text.Json;
using Helix.Application.Contracts.Services;
using Microsoft.AspNetCore.DataProtection;

namespace Helix.Infrastructure.Services;

/// <summary>
/// Protects mistake-review answer keys with ASP.NET Core Data Protection (encrypted and signed), the same way listening quiz keys
/// are protected, under a purpose of its own so one kind of token never opens as the other.
/// </summary>
public sealed class WorkoutAnswerKeyProtector : IWorkoutAnswerKeyProtector
{
    /// <summary>A set takes a few minutes; this leaves room for a break before the last answer.</summary>
    internal static readonly TimeSpan Lifetime = TimeSpan.FromHours(6);

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    private readonly ITimeLimitedDataProtector _protector;

    public WorkoutAnswerKeyProtector(IDataProtectionProvider provider) =>
        _protector = provider.CreateProtector("Helix.MistakeWorkout.AnswerKey.v1").ToTimeLimitedDataProtector();

    public string Protect(WorkoutAnswerKey key) =>
        _protector.Protect(JsonSerializer.Serialize(key, Json), Lifetime);

    public WorkoutAnswerKey? Unprotect(string token)
    {
        if (string.IsNullOrWhiteSpace(token)) return null;
        try
        {
            return JsonSerializer.Deserialize<WorkoutAnswerKey>(_protector.Unprotect(token), Json);
        }
        catch (Exception ex) when (ex is CryptographicException or FormatException or JsonException)
        {
            return null;
        }
    }
}
