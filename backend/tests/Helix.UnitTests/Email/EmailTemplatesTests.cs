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
}
