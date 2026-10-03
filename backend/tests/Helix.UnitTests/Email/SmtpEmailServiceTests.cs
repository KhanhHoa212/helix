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
}

