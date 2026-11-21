using Helix.Application.Contracts.Services;
using Helix.Infrastructure.Options;
using MailKit.Net.Smtp;
using MailKit.Security;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using MimeKit;

namespace Helix.Infrastructure.Services;

/// <summary>
/// SMTP implementation of <see cref="IEmailService"/> (MailKit).
/// Transport-only: templates live in Application so business wording stays with features.
/// Throws on delivery failure — callers MUST catch and log so notifications
/// never break the primary business flow (fail-safe rule).
/// </summary>
public class SmtpEmailService : IEmailService
{
    private readonly SmtpOptions _options;
    private readonly ILogger<SmtpEmailService> _logger;

    public SmtpEmailService(
        IOptions<SmtpOptions> options,
        ILogger<SmtpEmailService> logger)
    {
        _options = options.Value;
        _logger = logger;
    }

    public async Task SendEmailAsync(
        string to,
        string subject,
        string body,
        CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(to))
        {
            throw new ArgumentException("Recipient email cannot be empty.", nameof(to));
        }

        if (!_options.IsConfigured)
        {
            throw new InvalidOperationException(
                "SMTP email is not configured. Fill Smtp__* in backend/.env (see backend/.env.example).");
        }

        var message = BuildMessage(to, subject, body);

        try
        {
            using var client = new SmtpClient { Timeout = _options.TimeoutSeconds * 1000 };
            client.CheckCertificateRevocation = _options.CheckCertificateRevocation;
            await client.ConnectAsync(
                _options.Host,
                _options.Port,
                SecurityFor(_options.EnableSsl, _options.Port),
                cancellationToken);

            if (!string.IsNullOrWhiteSpace(_options.Username))
            {
                await client.AuthenticateAsync(_options.Username, _options.Password, cancellationToken);
            }

            await client.SendAsync(message, cancellationToken);
            await client.DisconnectAsync(true, cancellationToken);

            _logger.LogInformation("Email sent to {To} with subject {Subject}", to, subject);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Failed to send email to {To} with subject {Subject}", to, subject);
            throw;
        }
    }

    /// <summary>
    /// TLS is mandatory whenever <c>EnableSsl</c> is on. <see cref="SecureSocketOptions.Auto"/> was used
    /// before, but on any port other than 465 it means STARTTLS *when available*: an attacker on the path
    /// can strip the STARTTLS offer and receive the SMTP password and the activation/reset links in
    /// plain text. Port 465 is TLS from the first byte; every other port must upgrade with STARTTLS or
    /// the send fails.
    /// </summary>
    internal static SecureSocketOptions SecurityFor(bool enableSsl, int port) =>
        !enableSsl ? SecureSocketOptions.None
        : port == 465 ? SecureSocketOptions.SslOnConnect
        : SecureSocketOptions.StartTls;

    /// <summary>
    /// Builds the full MIME message without touching the network — the unit-test
    /// seam for the happy path (SmtpClient itself is not mockable).
    /// </summary>
    internal MimeMessage BuildMessage(string to, string? subject, string? body)
    {
        var senderEmail = !string.IsNullOrWhiteSpace(_options.FromEmail) && !_options.FromEmail.EndsWith("@helix.local", StringComparison.OrdinalIgnoreCase)
            ? _options.FromEmail
            : (!string.IsNullOrWhiteSpace(_options.Username) && _options.Username.Contains('@') ? _options.Username : _options.FromEmail);

        var senderDomain = senderEmail.Contains('@') ? senderEmail.Split('@').Last() : "helix.edu.vn";

        var message = new MimeMessage();
        message.From.Add(new MailboxAddress(_options.FromName, senderEmail));
        message.To.Add(MailboxAddress.Parse(to.Trim()));
        message.Subject = subject ?? string.Empty;
        // Gmail/Outlook cộng điểm khi mail có cả bản text thuần, không chỉ HTML.
        message.Body = new MultipartAlternative
        {
            new TextPart("plain") { Text = ToPlainText(body) },
            new TextPart("html") { Text = body ?? string.Empty }
        };

        message.MessageId = $"{Guid.NewGuid():N}@{senderDomain}";
        message.Headers.Add("Auto-Submitted", "auto-generated");
        message.Headers.Add("X-Mailer", "HELIX Platform");
        message.Headers.Add("X-Auto-Response-Suppress", "All");
        // No List-Unsubscribe: these are transactional messages (activation, password reset), not a list
        // one can leave. The header used to point at support@<sender domain> (support@gmail.com with a
        // Gmail sender) and announced one-click unsubscribe without the HTTPS URL RFC 8058 requires.

        return message;
    }

    internal static string ToPlainText(string? html)
    {
        if (string.IsNullOrWhiteSpace(html))
        {
            return string.Empty;
        }

        // Giữ lại URL của nút CTA để bản text vẫn dùng được link kích hoạt.
        var text = System.Text.RegularExpressions.Regex.Replace(
            html, @"<a\s+[^>]*href\s*=\s*""([^""]+)""[^>]*>(.*?)</a>",
            "$2: $1",
            System.Text.RegularExpressions.RegexOptions.IgnoreCase | System.Text.RegularExpressions.RegexOptions.Singleline);
        text = System.Text.RegularExpressions.Regex.Replace(text, "<[^>]+>", " ");
        text = System.Net.WebUtility.HtmlDecode(text);
        text = System.Text.RegularExpressions.Regex.Replace(text, @"[ \t]+", " ");
        text = System.Text.RegularExpressions.Regex.Replace(text, @"\n\s*\n+", "\n\n");
        return text.Trim();
    }
}
