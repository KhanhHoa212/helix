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
    public void ImportedStudentAccountReady_WithClassName_ContainsClassAndGoogleInstructions()
    {
        // Arrange
        const string fullName = "Tran Thi Mai";
        const string email = "mai.tran@hope.edu.vn";
        const string setupUrl = "https://helix.edu.vn/activate?token=abc-123";
        const string className = "Hope English A1";

        // Act
        var (subject, body) = EmailTemplates.ImportedStudentAccountReady(
            fullName, email, setupUrl, className: className);

        // Assert
        Assert.Contains(fullName, body);
        Assert.Contains(email, body);
        Assert.Contains(className, subject);
        Assert.Contains(className, body);
        Assert.Contains("Google", body);
        Assert.Contains("Thiết lập mật khẩu", body);
        Assert.Contains(setupUrl, body);
        Assert.Contains("72 giờ", body);
    }

    [Fact]
    public void ImportedStudentAccountReady_ClassNameWithAmpersand_IsRawInSubjectAndEncodedOnceInHtml()
    {
        // Act
        var (subject, body) = EmailTemplates.ImportedStudentAccountReady(
            "Tran Thi Mai", "mai.tran@hope.edu.vn", "https://helix.edu.vn/activate?token=abc", className: "Reading & Writing");

        // Assert: the subject is a plain-text header, the body is HTML encoded exactly once.
        Assert.Contains("Lớp Reading & Writing", subject);
        Assert.DoesNotContain("&amp;", subject);
        Assert.Contains("Reading &amp; Writing", body);
        Assert.DoesNotContain("&amp;amp;", body);
    }

    [Fact]
    public void ImportedStudentAccountReady_WithoutClass_UsesGenericSubjectAndExplainsExpiredLink()
    {
        // Act
        var (subject, body) = EmailTemplates.ImportedStudentAccountReady(
            "Tran Thi Mai", "mai.tran@hope.edu.vn", "https://helix.edu.vn/activate?token=abc");

        // Assert
        Assert.Equal("Tài khoản HELIX của bạn đã được kích hoạt", subject);
        Assert.DoesNotContain("ghi danh vào lớp", body);
        // An expired link must not strand a student who does not use Google.
        Assert.Contains("Quên mật khẩu", body);
    }

    [Fact]
    public void AccountActivation_ForPendingInvite_AsksToActivateAndDoesNotPromiseGoogleSignIn()
    {
        // Act: Pending accounts cannot sign in (Google included) until the link activates them.
        var (subject, body) = EmailTemplates.AccountActivation(
            "Nguyen Van An", "an@helix.test", "https://helix.edu.vn/activate?token=abc", "Mentor");

        // Assert
        Assert.Equal("Kích hoạt tài khoản HELIX của bạn", subject);
        Assert.Contains("Thiết lập mật khẩu &amp; Kích hoạt", body);
        Assert.DoesNotContain("Đăng nhập bằng Google", body);
        Assert.DoesNotContain("đã được kích hoạt thành công", body);
    }

    [Fact]
    public void AccountCreated_RoleWithAmpersand_IsEncodedOnceInPreheader()
    {
        // Act
        var (_, body) = EmailTemplates.AccountCreated("Le Tat Kien", "Mentor & Coach");

        // Assert
        Assert.Contains("Mentor &amp; Coach", body);
        Assert.DoesNotContain("&amp;amp;", body);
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

    [Fact]
    public void StudentEnrolledInClass_NamesClassAndCourse_AndCarriesNoToken()
    {
        var (subject, body) = EmailTemplates.StudentEnrolledInClass(
            "Nguyen Van A", "Reading & Writing", "IELTS 5.0", "https://helix.test/login");

        // Plain-text subject keeps the raw name; the HTML body encodes it exactly once.
        Assert.Equal("Bạn đã được xếp vào lớp Reading & Writing trên HELIX", subject);
        Assert.Contains("Reading &amp; Writing", body);
        Assert.DoesNotContain("&amp;amp;", body);
        Assert.Contains("IELTS 5.0", body);
        Assert.Contains("https://helix.test/login", body);
        Assert.DoesNotContain("token=", body);
    }

    [Fact]
    public void StudentEnrolledInClass_WithHtmlInjection_EncodesUserInput()
    {
        var (_, body) = EmailTemplates.StudentEnrolledInClass(
            "<script>x</script>", "<b>Class</b>", null, "https://helix.test/login");

        Assert.DoesNotContain("<script>", body);
        Assert.Contains("&lt;b&gt;Class&lt;/b&gt;", body);
    }
}
