using Helix.Application.Contracts.Services;
using Microsoft.Extensions.Configuration;

namespace Helix.Infrastructure.Services;

public class AppUrlService : IAppUrlService
{
    private readonly string _frontendBaseUrl;

    public AppUrlService(IConfiguration configuration)
    {
        _frontendBaseUrl = (configuration["FrontendBaseUrl"]
            ?? configuration.GetSection("Cors:AllowedOrigins").Get<string[]>()?.FirstOrDefault()
            ?? "http://localhost:5173").TrimEnd('/');
    }

    public string GetActivationUrl(string token)
    {
        return $"{_frontendBaseUrl}/auth/setup-password?token={Uri.EscapeDataString(token)}";
    }

    public string GetPasswordResetUrl(string token)
    {
        return $"{_frontendBaseUrl}/auth/reset-password?token={Uri.EscapeDataString(token)}";
    }

    public string GetLoginUrl() => $"{_frontendBaseUrl}/login";
}
