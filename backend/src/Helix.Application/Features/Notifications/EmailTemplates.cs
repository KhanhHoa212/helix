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
