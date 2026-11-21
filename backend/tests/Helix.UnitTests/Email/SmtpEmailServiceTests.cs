using Helix.Infrastructure.Options;
using Helix.Infrastructure.Services;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using Moq;

namespace Helix.UnitTests.Email;

public class SmtpEmailServiceTests
{
    private readonly Mock<ILogger<SmtpEmailService>> _loggerMock = new();

    private SmtpEmailService CreateService(SmtpOptions options) =>
        new(Options.Create(options), _loggerMock.Object);

    [Fact]
    public async Task SendEmailAsync_WhenSmtpUnconfigured_ThrowsInvalidOperationException()
    {
        // Arrange — fail-safe: clear error instead of silently dropping the email.
        var service = CreateService(new SmtpOptions());

        // Act & Assert — no network touched.
        await Assert.ThrowsAsync<InvalidOperationException>(() =>
            service.SendEmailAsync("student@helix.local", "Subject", "<p>Hi</p>"));
    }

    [Fact]
    public async Task SendEmailAsync_WhenRecipientIsEmpty_ThrowsArgumentException()
    {
        // Arrange
        var service = CreateService(new SmtpOptions
        {
            Host = "sandbox.smtp.mailtrap.io",
            Username = "user",
            Password = "pass"
        });

        // Act & Assert
        await Assert.ThrowsAsync<ArgumentException>(() =>
            service.SendEmailAsync("   ", "Subject", "<p>Hi</p>"));
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("   ")]
    public void ToPlainText_WhenNullOrWhiteSpace_ReturnsEmptyString(string? html)
    {
        var text = SmtpEmailService.ToPlainText(html);
        Assert.Equal(string.Empty, text);
    }

    [Fact]
    public void ToPlainText_ConvertsAnchorTagsToTextAndUrl()
    {
        var html = "<p>Vui lòng click vào link sau: <a href=\"https://app.helix.edu.vn/activate?token=xyz\">Kích hoạt ngay</a> để hoàn tất.</p>";
        var text = SmtpEmailService.ToPlainText(html);

        Assert.Contains("Kích hoạt ngay: https://app.helix.edu.vn/activate?token=xyz", text);
        Assert.DoesNotContain("<a", text);
        Assert.DoesNotContain("</a>", text);
        Assert.DoesNotContain("<p>", text);
    }

    [Fact]
    public void ToPlainText_StripsHtmlTagsAndDecodesEntities()
    {
        var html = "<h1>HELIX Platform &amp; Support</h1><p>Welcome &lt;Student&gt; to &#39;HELIX&#39;!</p>";
        var text = SmtpEmailService.ToPlainText(html);

        Assert.Contains("HELIX Platform & Support", text);
        Assert.Contains("Welcome <Student> to 'HELIX'!", text);
        Assert.DoesNotContain("<h1>", text);
        Assert.DoesNotContain("<p>", text);
    }

    [Fact]
    public void BuildMessage_WhenConfigured_ProducesMultipartWithDeliverabilityHeaders()
    {
        // Arrange — no network touched; exercises the happy-path MIME shape.
        var service = CreateService(new SmtpOptions
        {
            Host = "smtp.helix.edu.vn",
            Username = "noreply@helix.edu.vn",
            Password = "secret",
            FromEmail = "noreply@helix.edu.vn",
            FromName = "HELIX"
        });

        // Act
        var message = service.BuildMessage(
            "student@helix.local", "Kích hoạt tài khoản", "<p>Xin chào <a href=\"https://app.test/setup?token=abc\">bấm vào đây</a></p>");

        // Assert — stable sender, recipient, subject.
        Assert.Contains("noreply@helix.edu.vn", message.From.ToString());
        Assert.Equal("student@helix.local", Assert.Single(message.To).ToString());
        Assert.Equal("Kích hoạt tài khoản", message.Subject);

        // Assert — multipart/alternative with plain + html parts.
        var alternative = Assert.IsType<MimeKit.MultipartAlternative>(message.Body);
        Assert.Equal(2, alternative.Count);
        Assert.Equal("plain", alternative[0].ContentType.MediaSubtype);
        Assert.Equal("html", alternative[1].ContentType.MediaSubtype);
        Assert.Contains("https://app.test/setup?token=abc", ((MimeKit.TextPart)alternative[0]).Text);

        // Assert — anti-spam headers + domain-aligned Message-Id.
        Assert.EndsWith("@helix.edu.vn", message.MessageId, StringComparison.Ordinal);
        Assert.Equal("HELIX Platform", message.Headers["X-Mailer"]);
        // Transactional mail is not a list: no unsubscribe headers (MAIL-05).
        Assert.False(message.Headers.Contains("List-Unsubscribe"));
        Assert.False(message.Headers.Contains("List-Unsubscribe-Post"));
    }

    [Theory]
    // MAIL-01: with EnableSsl, TLS is required. Auto meant STARTTLS-when-available, which an attacker
    // on the path can strip to read the SMTP password and the links in plain text.
    [InlineData(true, 587, MailKit.Security.SecureSocketOptions.StartTls)]
    [InlineData(true, 2525, MailKit.Security.SecureSocketOptions.StartTls)]
    [InlineData(true, 25, MailKit.Security.SecureSocketOptions.StartTls)]
    [InlineData(true, 465, MailKit.Security.SecureSocketOptions.SslOnConnect)]
    [InlineData(false, 587, MailKit.Security.SecureSocketOptions.None)]
    public void SecurityFor_EnableSsl_NeverFallsBackToPlainText(
        bool enableSsl, int port, MailKit.Security.SecureSocketOptions expected) =>
        Assert.Equal(expected, SmtpEmailService.SecurityFor(enableSsl, port));

    [Fact]
    public void BuildMessage_WhenFromEmailIsPlaceholder_FallsBackToUsername()
    {
        // Arrange — helix.local must never leave the building.
        var service = CreateService(new SmtpOptions
        {
            Host = "smtp.gmail.com",
            Username = "helixfptsupport@gmail.com",
            Password = "secret",
            FromEmail = "noreply@helix.local",
            FromName = "HELIX"
        });

        // Act
        var message = service.BuildMessage("a@helix.local", "Hi", "<p>Hi</p>");

        // Assert
        Assert.Contains("helixfptsupport@gmail.com", message.From.ToString());
        Assert.DoesNotContain("helix.local", message.From.ToString());
    }
}

