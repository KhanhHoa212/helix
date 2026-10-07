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
                _options.EnableSsl ? SecureSocketOptions.Auto : SecureSocketOptions.None,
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
        message.Headers.Add("List-Unsubscribe", $"<mailto:support@{senderDomain}>");
        message.Headers.Add("List-Unsubscribe-Post", "List-Unsubscribe=One-Click");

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
