using Google.Apis.Auth;
using Helix.Application.Contracts.Identity;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;

namespace Helix.Infrastructure.Identity;

public class GoogleAuthService : IGoogleAuthService
{
    private readonly IConfiguration _configuration;
    private readonly ILogger<GoogleAuthService> _logger;

    public GoogleAuthService(IConfiguration configuration, ILogger<GoogleAuthService> logger)
    {
        _configuration = configuration;
        _logger = logger;
    }

    public async Task<GoogleUserInfo?> ValidateIdTokenAsync(string idToken, CancellationToken cancellationToken = default)
    {
        var rawClientId = _configuration["Google:ClientId"];
        if (string.IsNullOrWhiteSpace(rawClientId))
        {
            _logger.LogError("Google ClientId is not configured in environment or appsettings.");
            throw new InvalidOperationException("Google ClientId is not configured.");
        }

        var clientId = rawClientId.Trim().Trim('\r', '\n', ' ', '"', '\'');

        try
        {
            var settings = new GoogleJsonWebSignature.ValidationSettings
            {
                Audience = new[] { clientId }
            };

            var payload = await GoogleJsonWebSignature.ValidateAsync(idToken, settings);
            if (payload == null || string.IsNullOrWhiteSpace(payload.Email))
            {
                _logger.LogWarning("Google token validation returned empty payload or missing email.");
                return null;
            }

            // The email is the account key for pre-provisioned users. Never link an
            // account from an address Google has not verified.
            if (!payload.EmailVerified)
            {
                _logger.LogWarning("Google token for {Email} has an unverified email address.", payload.Email);
                return null;
            }

            return new GoogleUserInfo(
                GoogleId: payload.Subject,
                Email: payload.Email.ToLowerInvariant(),
                FullName: string.IsNullOrWhiteSpace(payload.Name) ? payload.Email : payload.Name,
                AvatarUrl: payload.Picture
            );
        }
        catch (InvalidJwtException ex)
        {
            _logger.LogWarning(ex, "Google ID token validation failed: Invalid JWT. Configured ClientId='{ClientId}', Reason: {Message}", clientId, ex.Message);
            return null;
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "An unexpected error occurred while validating Google ID token. Configured ClientId='{ClientId}', Reason: {Message}", clientId, ex.Message);
            return null;
        }
    }
}
