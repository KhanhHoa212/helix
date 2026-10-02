using System.Net;

namespace Helix.Application.Features.Notifications;

/// <summary>
/// Single source of truth for email wording and layout.
/// Feature handlers build (subject, body) here and send via <see cref="Contracts.Services.IEmailService"/>.
/// All user inputs are HTML-encoded — never interpolate raw strings into the body.
/// </summary>
public static class EmailTemplates
{
    public static (string Subject, string HtmlBody) Welcome(string studentName, string? className)    {
        var safeName = WebUtility.HtmlEncode(string.IsNullOrWhiteSpace(studentName) ? "bạn" : studentName.Trim());
        var safeClass = string.IsNullOrWhiteSpace(className)
            ? "khóa học tiếng Anh của bạn"
            : $"lớp <strong>{WebUtility.HtmlEncode(className.Trim())}</strong>";

        var subject = $"Chào mừng {safeName} đến với HELIX";
        var content = $@"<p>Xin chào {safeName},</p>
<p>Tài khoản học tập của bạn đã được tạo. Bạn đã được xếp vào {safeClass}.</p>
<p>Hãy đăng nhập để hoàn thiện hồ sơ học tập và làm bài kiểm tra xếp lớp.</p>";

        return (subject, Layout("Chào mừng đến với HELIX", content));
    }

    /// <summary>
    /// Account-provisioning email for admin-created accounts. Never includes a
    /// password — the temporary credential is handed over out-of-band (BR-04).
    /// </summary>
    public static (string Subject, string HtmlBody) AccountCreated(string fullName, string roleName)
    {
        var safeName = WebUtility.HtmlEncode(string.IsNullOrWhiteSpace(fullName) ? "bạn" : fullName.Trim());
        var safeRole = WebUtility.HtmlEncode(string.IsNullOrWhiteSpace(roleName) ? "thành viên" : roleName.Trim());

        var subject = "Tài khoản HELIX của bạn đã được tạo";
        var content = $@"<p>Xin chào {safeName},</p>
<p>Quản trị viên đã tạo cho bạn một tài khoản <strong>{safeRole}</strong> trên hệ thống HELIX.</p>
<p>Hãy đăng nhập bằng địa chỉ email này và mật khẩu tạm được cung cấp riêng để bắt đầu.</p>";

        return (subject, Layout("Tài khoản đã được tạo", content));
    }

    /// <summary>
    /// Activation email for bulk-imported student accounts. Contains a one-time
    /// link to set a password and activate the account (BR-03: 72 h expiry).
    /// </summary>
    public static (string Subject, string HtmlBody) AccountActivation(
        string fullName, string email, string activationUrl, string? roleName = "Học viên")
    {
        var safeName = WebUtility.HtmlEncode(string.IsNullOrWhiteSpace(fullName) ? "bạn" : fullName.Trim());
        var safeEmail = WebUtility.HtmlEncode(email);
        var safeUrl = WebUtility.HtmlEncode(activationUrl);
        var safeRole = WebUtility.HtmlEncode(string.IsNullOrWhiteSpace(roleName) ? "thành viên" : roleName.Trim());

        var subject = "Kích hoạt tài khoản HELIX của bạn";
        var content = $@"<p>Xin chào {safeName},</p>
<p>Quản trị viên đã tạo cho bạn một tài khoản <strong>{safeRole}</strong> trên hệ thống HELIX với địa chỉ email <strong>{safeEmail}</strong>.</p>
<p>Để bắt đầu sử dụng, vui lòng bấm nút bên dưới để thiết lập mật khẩu:</p>
<p style=""text-align:center;margin:24px 0;"">
  <a href=""{safeUrl}""
     style=""display:inline-block;padding:12px 28px;background:#1d4ed8;color:#ffffff;
            text-decoration:none;border-radius:6px;font-weight:bold;font-size:14px;"">
    Thiết lập mật khẩu
  </a>
</p>
<p style=""color:#6b7280;font-size:13px;"">Liên kết này có hiệu lực trong <strong>72 giờ</strong>. Nếu hết hạn, hãy liên hệ quản trị viên để được gửi lại.</p>";

        return (subject, Layout("Kích hoạt tài khoản", content));
    }

    /// <summary>
    /// Password reset email for forgotten credentials (BR-02: 15-minute expiry).
    /// Contains a single-use link to reset the user's password.
    /// </summary>
    public static (string Subject, string HtmlBody) PasswordReset(
        string fullName, string email, string resetUrl)
    {
        var safeName = WebUtility.HtmlEncode(string.IsNullOrWhiteSpace(fullName) ? "bạn" : fullName.Trim());
        var safeEmail = WebUtility.HtmlEncode(email);
        var safeUrl = WebUtility.HtmlEncode(resetUrl);

        var subject = "Đặt lại mật khẩu HELIX của bạn";
        var content = $@"<p>Xin chào {safeName},</p>
<p>Chúng tôi nhận được yêu cầu đặt lại mật khẩu cho tài khoản HELIX với địa chỉ email <strong>{safeEmail}</strong>.</p>
<p>Vui lòng bấm nút bên dưới để tiến hành đặt mật khẩu mới:</p>
<p style=""text-align:center;margin:24px 0;"">
  <a href=""{safeUrl}""
     style=""display:inline-block;padding:12px 28px;background:#1d4ed8;color:#ffffff;
            text-decoration:none;border-radius:6px;font-weight:bold;font-size:14px;"">
    Đặt lại mật khẩu
  </a>
</p>
<p style=""color:#b91c1c;font-size:13px;font-weight:bold;"">Liên kết này chỉ có hiệu lực trong vòng <strong>15 phút</strong> và chỉ sử dụng được <strong>một lần</strong> (BR-02).</p>
<p style=""color:#6b7280;font-size:13px;"">Nếu bạn không gửi yêu cầu này, vui lòng bỏ qua email. Mật khẩu hiện tại của bạn vẫn được giữ nguyên an toàn.</p>";

        return (subject, Layout("Đặt lại mật khẩu", content));
    }

    private static string Layout(string title, string content) =>
        $@"<!DOCTYPE html><html lang=""vi""><head><meta charset=""utf-8""></head>
<body style=""font-family:Arial,sans-serif;color:#1f2937;max-width:560px;margin:0 auto;"">
<div style=""background:#1d4ed8;color:#ffffff;padding:16px 24px;border-radius:8px 8px 0 0;"">
<strong>HELIX</strong> — Hope English Learning &amp; Intelligent eXperience</div>
<div style=""border:1px solid #e5e7eb;border-top:none;padding:24px;border-radius:0 0 8px 8px;"">
<h2 style=""margin-top:0;"">{title}</h2>
{content}
<p style=""color:#6b7280;font-size:12px;"">Email tự động — vui lòng không trả lời.</p>
</div></body></html>";
}
