using Microsoft.Extensions.Configuration;

namespace Helix.Infrastructure.Options;

public sealed class GoogleCalendarOptions
{
    public const string Scope = "https://www.googleapis.com/auth/calendar.app.created";
    public bool Enabled { get; init; }
    public bool WorkerEnabled { get; init; } = true;
    public string ClientId { get; init; } = "";
    public string ClientSecret { get; init; } = "";
    public string RedirectUri { get; init; } = "";
    public string FrontendBaseUrl { get; init; } = "";
    /// <summary>Base64 of 32 random bytes, identical on every server that shares the database. Empty: per-server keys.</summary>
    public string TokenKey { get; init; } = "";
    public byte[]? TokenKeyBytes => ParseKey(TokenKey);
    public bool Available => Enabled && WorkerEnabled && !string.IsNullOrWhiteSpace(ClientId) && !string.IsNullOrWhiteSpace(ClientSecret)
        && (string.IsNullOrWhiteSpace(TokenKey) || TokenKeyBytes is not null)
        && IsSafeUrl(RedirectUri) && IsSafeUrl(FrontendBaseUrl)
        && new Uri(RedirectUri).AbsolutePath == "/api/google-calendar/callback";
    public static bool IsSafeUrl(string value) => Uri.TryCreate(value, UriKind.Absolute, out var uri)
        && string.IsNullOrEmpty(uri.UserInfo) && string.IsNullOrEmpty(uri.Query) && string.IsNullOrEmpty(uri.Fragment)
        && (uri.Scheme == "https" || uri.Scheme == "http" && uri.IsLoopback);
    private static byte[]? ParseKey(string value)
    {
        if (string.IsNullOrWhiteSpace(value)) return null;
        try { var bytes = Convert.FromBase64String(value.Trim()); return bytes.Length == 32 ? bytes : null; }
        catch (FormatException) { return null; }
    }
    public static GoogleCalendarOptions Read(IConfiguration c)
    {
        var id = c["GoogleCalendar:ClientId"];
        var secret = c["GoogleCalendar:ClientSecret"];
        var separate = !string.IsNullOrWhiteSpace(id) || !string.IsNullOrWhiteSpace(secret);
        return new()
        {
            Enabled = c.GetValue<bool>("GoogleCalendar:Enabled"),
            WorkerEnabled = c.GetValue<bool?>("GoogleCalendar:WorkerEnabled")
                ?? c.GetValue<bool?>("BackgroundJobs:Enabled") ?? true,
            ClientId = (separate ? id ?? "" : c["Google:ClientId"] ?? "").Trim(),
            ClientSecret = (separate ? secret ?? "" : c["Google:ClientSecret"] ?? "").Trim(),
            RedirectUri = (c["GoogleCalendar:RedirectUri"] ?? "").Trim(),
            TokenKey = (c["GoogleCalendar:TokenKey"] ?? "").Trim(),
            FrontendBaseUrl = (c["FrontendBaseUrl"] ?? c.GetSection("Cors:AllowedOrigins").Get<string[]>()?.FirstOrDefault() ?? "http://localhost:5173").TrimEnd('/')
        };
    }
}
