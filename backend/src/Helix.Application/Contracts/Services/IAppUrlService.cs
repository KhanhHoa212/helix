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

    /// <summary>
    /// Generates the frontend URL for resetting password with a reset token (BR-02).
    /// </summary>
    string GetPasswordResetUrl(string token);

    /// <summary>
    /// The frontend sign-in page, for emails that only invite the user back (no token).
    /// </summary>
    string GetLoginUrl();
}
