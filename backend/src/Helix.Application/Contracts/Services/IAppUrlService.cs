namespace Helix.Application.Contracts.Services;

/// <summary>
/// Service for resolving frontend URLs (activation links, password reset links, etc.).
/// </summary>
public interface IAppUrlService
{
    /// <summary>
    /// Generates the frontend URL for activating an account and setting a password.
    /// </summary>
    string GetActivationUrl(string token);
}
