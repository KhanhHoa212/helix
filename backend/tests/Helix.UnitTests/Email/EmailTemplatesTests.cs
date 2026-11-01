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
        Assert.DoesNotContain("BR-04", body);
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

    [Fact]
    public void AccountActivation_ContainsRecipientAndUrl_AndNeverInternalRuleCode()
    {
        // Arrange
        const string fullName = "Tran Thi Mai";
        const string email = "mai.tran@hope.edu.vn";
        const string activationUrl = "https://helix.edu.vn/activate?token=abc-123";

        // Act
        var (subject, body) = EmailTemplates.AccountActivation(fullName, email, activationUrl);

        // Assert
        Assert.Contains(fullName, body);
        Assert.Contains(email, body);
        Assert.Contains(activationUrl, body);
        Assert.Contains("72 giờ", body);
        Assert.DoesNotContain("BR-03", body);
    }

    [Fact]
    public void AccountActivation_WithHtmlInjection_EncodesUserInput()
    {
        // Arrange
        const string malicious = "<script>alert('activation')</script>";
        const string email = "safe@example.test";
        const string url = "https://example.test/activate";

        // Act
        var (_, body) = EmailTemplates.AccountActivation(malicious, email, url);

        // Assert
        Assert.DoesNotContain(malicious, body);
        Assert.Contains("&lt;script&gt;", body);
    }

    [Fact]
    public void PasswordReset_ContainsRecipientAndUrl_AndNeverInternalRuleCode()
    {
        // Arrange
        const string fullName = "Nguyen Van B";
        const string email = "b.nguyen@hope.edu.vn";
        const string resetUrl = "https://helix.edu.vn/reset-password?token=xyz-789";

        // Act
        var (subject, body) = EmailTemplates.PasswordReset(fullName, email, resetUrl);

        // Assert
        Assert.Contains(fullName, body);
        Assert.Contains(email, body);
        Assert.Contains(resetUrl, body);
        Assert.Contains("15 phút", body);
        Assert.DoesNotContain("BR-02", body);
    }

    [Fact]
    public void PasswordReset_WithHtmlInjection_EncodesUserInput()
    {
        // Arrange
        const string malicious = "<b>Malicious Name</b>";
        const string email = "user@example.test";
        const string url = "https://example.test/reset";

        // Act
        var (_, body) = EmailTemplates.PasswordReset(malicious, email, url);

        // Assert
        Assert.DoesNotContain(malicious, body);
        Assert.Contains("&lt;b&gt;Malicious Name&lt;/b&gt;", body);
    }
}
