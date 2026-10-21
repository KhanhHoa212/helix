using System.ComponentModel.DataAnnotations;

namespace Helix.Infrastructure.Options;

/// <summary>
/// SMTP settings for the shared email service.
/// Deliberately NOT validated on startup: email is best-effort infrastructure and
/// must never prevent the API from booting on machines without mailbox config.
/// <see cref="Services.SmtpEmailService"/> throws a clear error at send-time instead.
/// Secrets come from backend/.env (local) or environment variables (production).
/// See backend/.env.example.
/// </summary>
public class SmtpOptions
{
    public const string SectionName = "Smtp";

    public string Host { get; set; } = string.Empty;

    [Range(1, 65535)]
    public int Port { get; set; } = 587;

    public string Username { get; set; } = string.Empty;

    public string Password { get; set; } = string.Empty;

    public string FromEmail { get; set; } = "noreply@helix.local";

    public string FromName { get; set; } = "HELIX";

    public bool EnableSsl { get; set; } = true;

    /// <summary>
    /// Whether to check certificate revocation with the CA's online CRL/OCSP servers.
    /// Defaults to false to prevent network/firewall timeouts when CRL servers are offline or blocked.
    /// </summary>
    public bool CheckCertificateRevocation { get; set; } = false;

    [Range(5, 300)]
    public int TimeoutSeconds { get; set; } = 30;

    public bool IsConfigured =>
        !string.IsNullOrWhiteSpace(Host) &&
        !string.IsNullOrWhiteSpace(Username) &&
        !string.IsNullOrWhiteSpace(Password);
}
