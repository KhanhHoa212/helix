using System.Security.Cryptography;
using System.Text;
using Helix.Infrastructure.Options;
using Microsoft.AspNetCore.DataProtection;

namespace Helix.Infrastructure.Services;

/// <summary>
/// Encrypts Google Calendar credentials before they are stored. With <c>GoogleCalendar:TokenKey</c> configured, every
/// server that shares the database (the deployed API and a local API) uses the same key, so a connection made on one is
/// readable on the other. Values written before the key existed were protected with the server's own DataProtection key
/// ring; they are still read here, and rewritten with the shared key the next time the connection is saved.
/// </summary>
public sealed class GoogleCalendarTokenProtector
{
    private const string SharedPrefix = "g1:";
    private const int NonceSize = 12;
    private const int TagSize = 16;
    private readonly byte[]? key;
    private readonly IDataProtector legacy;

    public GoogleCalendarTokenProtector(GoogleCalendarOptions options, IDataProtectionProvider protection)
    {
        key = options.TokenKeyBytes;
        legacy = protection.CreateProtector("HELIX.GoogleCalendar.Credentials.v1");
    }

    /// <summary>True when the value was not written with the shared key and should be rewritten once it has been read.</summary>
    public bool NeedsUpgrade(string protectedValue) => key is not null && !protectedValue.StartsWith(SharedPrefix, StringComparison.Ordinal);

    public string Protect(string value)
    {
        if (key is null) return legacy.Protect(value);
        var plain = Encoding.UTF8.GetBytes(value);
        var nonce = RandomNumberGenerator.GetBytes(NonceSize);
        var cipher = new byte[plain.Length];
        var tag = new byte[TagSize];
        using (var aes = new AesGcm(key, TagSize)) aes.Encrypt(nonce, plain, cipher, tag);
        return SharedPrefix + Convert.ToBase64String([.. nonce, .. tag, .. cipher]);
    }

    /// <exception cref="CryptographicException">The value was protected by another server's key ring, or was altered.</exception>
    public string Unprotect(string protectedValue)
    {
        if (!protectedValue.StartsWith(SharedPrefix, StringComparison.Ordinal)) return legacy.Unprotect(protectedValue);
        if (key is null) throw new CryptographicException("GoogleCalendar:TokenKey is not configured on this server.");
        byte[] data;
        try { data = Convert.FromBase64String(protectedValue[SharedPrefix.Length..]); }
        catch (FormatException e) { throw new CryptographicException("The protected value is malformed.", e); }
        if (data.Length < NonceSize + TagSize) throw new CryptographicException("The protected value is malformed.");
        var plain = new byte[data.Length - NonceSize - TagSize];
        using (var aes = new AesGcm(key, TagSize))
            aes.Decrypt(data.AsSpan(0, NonceSize), data.AsSpan(NonceSize + TagSize), data.AsSpan(NonceSize, TagSize), plain);
        return Encoding.UTF8.GetString(plain);
    }
}
