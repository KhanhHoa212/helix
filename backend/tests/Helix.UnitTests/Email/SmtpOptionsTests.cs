using System.ComponentModel.DataAnnotations;
using Helix.Infrastructure.Options;

namespace Helix.UnitTests.Email;

public class SmtpOptionsTests
{
    [Fact]
    public void IsConfigured_WhenEmpty_ReturnsFalse()
    {
        // Arrange
        var options = new SmtpOptions();

        // Act
        var result = options.IsConfigured;

        // Assert
        Assert.False(result);
    }

    [Fact]
    public void IsConfigured_WhenHostAndCredentialsPresent_ReturnsTrue()
    {
        // Arrange
        var options = new SmtpOptions
        {
            Host = "sandbox.smtp.mailtrap.io",
            Username = "user",
            Password = "pass"
        };

        // Act
        var result = options.IsConfigured;

        // Assert
        Assert.True(result);
    }

    [Fact]
    public void Defaults_MatchLocalDevExpectations()
    {
        // Arrange
        var options = new SmtpOptions();

        // Act & Assert
        Assert.Equal(587, options.Port);
        Assert.Equal("HELIX", options.FromName);
        Assert.True(options.EnableSsl);
    }

    [Fact]
    public void Validate_WhenPortOutOfRange_Fails()
    {
        // Arrange
        var options = new SmtpOptions { Port = 0 };
        var results = new List<ValidationResult>();

        // Act
        var valid = Validator.TryValidateObject(
            options, new ValidationContext(options), results, validateAllProperties: true);

        // Assert
        Assert.False(valid);
        Assert.Contains(results, r => r.MemberNames.Contains(nameof(SmtpOptions.Port)));
    }
}
