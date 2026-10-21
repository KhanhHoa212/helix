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
    }

    private static bool IsHttpsOrigin(string? value) =>
        Uri.TryCreate(value, UriKind.Absolute, out var uri)
        && uri.Scheme == Uri.UriSchemeHttps && !uri.IsLoopback
        && string.IsNullOrEmpty(uri.UserInfo) && uri.AbsolutePath == "/"
        && string.IsNullOrEmpty(uri.Query) && string.IsNullOrEmpty(uri.Fragment);
}
