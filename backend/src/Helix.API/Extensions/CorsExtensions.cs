namespace Helix.API.Extensions;

public static class CorsExtensions
{
    public const string AllowFrontend = "AllowFrontend";

    public static IServiceCollection AddCorsPolicy(this IServiceCollection services, IConfiguration configuration)
    {
        var allowedOrigins = configuration.GetSection("Cors:AllowedOrigins").Get<string[]>()
            ?? new[] { "http://localhost:5173" };

        services.AddCors(options =>
        {
            options.AddPolicy(AllowFrontend, builder =>
            {
                builder
                    .WithOrigins(allowedOrigins)
                    .AllowAnyMethod()
                    .AllowAnyHeader()
                    // Retry-After lets the client wait exactly as long as a 429 asks (AI feedback batches).
                    .WithExposedHeaders("Content-Disposition", "Retry-After")
                    .AllowCredentials();
            });
        });

        return services;
    }
}
