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
    public bool Available => Enabled && WorkerEnabled && !string.IsNullOrWhiteSpace(ClientId) && !string.IsNullOrWhiteSpace(ClientSecret)
        && IsSafeUrl(RedirectUri) && IsSafeUrl(FrontendBaseUrl)
        && new Uri(RedirectUri).AbsolutePath == "/api/google-calendar/callback";
    public static bool IsSafeUrl(string value) => Uri.TryCreate(value, UriKind.Absolute, out var uri)
        && string.IsNullOrEmpty(uri.UserInfo) && string.IsNullOrEmpty(uri.Query) && string.IsNullOrEmpty(uri.Fragment)
        && (uri.Scheme == "https" || uri.Scheme == "http" && uri.IsLoopback);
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
            FrontendBaseUrl = (c["FrontendBaseUrl"] ?? c.GetSection("Cors:AllowedOrigins").Get<string[]>()?.FirstOrDefault() ?? "http://localhost:5173").TrimEnd('/')
        };
    }
}
