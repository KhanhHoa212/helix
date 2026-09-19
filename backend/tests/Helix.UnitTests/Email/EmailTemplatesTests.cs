using Helix.Application.Features.Notifications;

namespace Helix.UnitTests.Email;

public class EmailTemplatesTests
{
    [Fact]
    public void Welcome_WithStudentAndClass_ContainsBothInBody()
    {
        // Arrange
        const string studentName = "Nguyen Van A";
        const string className = "Starter 01";

        // Act
        var (subject, body) = EmailTemplates.Welcome(studentName, className);

        // Assert
        Assert.Contains(studentName, subject);
        Assert.Contains(studentName, body);
        Assert.Contains(className, body);
    }

    [Fact]
    public void Welcome_WithoutClassName_FallsBackToGenericText()
    {
        // Arrange & Act
        var (_, body) = EmailTemplates.Welcome("An", className: null);

        // Assert
        Assert.Contains("khóa học tiếng Anh của bạn", body);
    }

    [Fact]
    public void Welcome_WithHtmlInjection_EncodesUserInput()
    {
        // Arrange
        const string malicious = "<script>alert('x')</script>";

        // Act
        var (subject, body) = EmailTemplates.Welcome(malicious, malicious);

        // Assert
        Assert.DoesNotContain(malicious, subject);
        Assert.DoesNotContain(malicious, body);
        Assert.Contains("&lt;script&gt;", body);
    }

    [Fact]
    public void AccountCreated_WithNameAndRole_ContainsBothAndNeverPassword()
    {
        // Arrange
        const string password = "Secret@123";

        // Act
        var (subject, body) = EmailTemplates.AccountCreated("Le Tat Kien", "Mentor");

        // Assert
        Assert.False(string.IsNullOrWhiteSpace(subject));
        Assert.Contains("Le Tat Kien", body);
        Assert.Contains("Mentor", body);
        Assert.DoesNotContain(password, subject + body);
    }

    [Fact]
    public void AccountCreated_WithHtmlInjection_EncodesUserInput()
    {
        // Arrange
        const string malicious = "<img src=x onerror=alert(1)>";

        // Act
        var (_, body) = EmailTemplates.AccountCreated(malicious, malicious);

        // Assert
        Assert.DoesNotContain(malicious, body);
        Assert.Contains("&lt;img", body);
    }
}
