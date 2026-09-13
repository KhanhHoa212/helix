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
}
