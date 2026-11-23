using Npgsql;

namespace Helix.API.Extensions;

public static class DeploymentConfigurationExtensions
{
    public static void ValidateDeploymentConfiguration(this IConfiguration configuration, IHostEnvironment environment)
    {
        if (environment.IsDevelopment()) return;

        NpgsqlConnectionStringBuilder database;
        try
        {
            database = new NpgsqlConnectionStringBuilder(configuration.GetConnectionString("DefaultConnection") ?? "");
        }
        catch (ArgumentException)
        {
            // Never echo a connection string (including parse-error values) into startup logs.
            throw new InvalidOperationException("Configure a valid Npgsql ConnectionStrings__DefaultConnection.");
        }

        if (string.IsNullOrWhiteSpace(database.Host) || string.IsNullOrWhiteSpace(database.Database)
            || string.IsNullOrWhiteSpace(database.Username))
            throw new InvalidOperationException("ConnectionStrings__DefaultConnection must specify Host, Database and Username.");
        if (database.SslMode is SslMode.Disable or SslMode.Allow or SslMode.Prefer)
            throw new InvalidOperationException("Production database connections require TLS. Prefer SSL Mode=VerifyFull with trusted certificates.");

        if (!IsHttpsOrigin(configuration["FrontendBaseUrl"]))
            throw new InvalidOperationException("FrontendBaseUrl must be a public HTTPS origin without a path, query or fragment.");

        var origins = configuration.GetSection("Cors:AllowedOrigins").Get<string[]>() ?? [];
        if (origins.Length == 0 || origins.Any(origin => !IsHttpsOrigin(origin) || origin.EndsWith('/'))
            || !origins.Any(origin => string.Equals(origin.TrimEnd('/'),
                configuration["FrontendBaseUrl"]!.TrimEnd('/'), StringComparison.OrdinalIgnoreCase)))
            throw new InvalidOperationException("Cors__AllowedOrigins must contain public HTTPS origins without trailing slashes, including FrontendBaseUrl.");

        // MAIL-01: SMTP carries the account password and the activation/reset links. Plain text is only
        // acceptable to a relay on this machine (loopback), never across a network.
        var smtpHost = configuration["Smtp:Host"];
        if (!string.IsNullOrWhiteSpace(smtpHost) && !configuration.GetValue("Smtp:EnableSsl", true)
            && !IsLoopbackHost(smtpHost))
            throw new InvalidOperationException(
                "Smtp__EnableSsl=false is not allowed outside Development: SMTP credentials and account links would travel unencrypted. "
                + "Use port 465 (TLS) or 587 (STARTTLS) with Smtp__EnableSsl=true.");

        // AI-01: catalog generation/review and the placement summary send content to an external AI
        // provider, and the team has not chosen one for them yet. Production must name it explicitly
        // (Ai__Provider=DeepSeek|Gemini) instead of inheriting the code default. Assignment feedback
        // has its own, decided setting (Ai__FeedbackProvider, DeepSeek by default).
        if (string.IsNullOrWhiteSpace(configuration["Ai:Provider"]))
            throw new InvalidOperationException(
                "Set Ai__Provider (DeepSeek or Gemini) explicitly outside Development: it selects where catalog and "
                + "placement content is sent, and that provider has not been decided by default.");
    }

    private static bool IsLoopbackHost(string host) =>
        string.Equals(host.Trim(), "localhost", StringComparison.OrdinalIgnoreCase)
        || (System.Net.IPAddress.TryParse(host.Trim(), out var address) && System.Net.IPAddress.IsLoopback(address));

    private static bool IsHttpsOrigin(string? value) =>
        Uri.TryCreate(value, UriKind.Absolute, out var uri)
        && uri.Scheme == Uri.UriSchemeHttps && !uri.IsLoopback
        && string.IsNullOrEmpty(uri.UserInfo) && uri.AbsolutePath == "/"
        && string.IsNullOrEmpty(uri.Query) && string.IsNullOrEmpty(uri.Fragment);
}
