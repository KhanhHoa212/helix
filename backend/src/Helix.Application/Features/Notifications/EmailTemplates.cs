using System.Net;

namespace Helix.Application.Features.Notifications;

/// <summary>
/// Single source of truth for email wording and layout.
/// Feature handlers build (subject, body) here and send via <see cref="Contracts.Services.IEmailService"/>.
/// All user inputs are HTML-encoded — never interpolate raw strings into the body.
/// Follows enterprise email client guidelines (Gmail, Outlook, Apple Mail responsive layout).
/// </summary>
public static class EmailTemplates
{
    public static (string Subject, string HtmlBody) Welcome(string studentName, string? className)
    {
        var safeName = WebUtility.HtmlEncode(string.IsNullOrWhiteSpace(studentName) ? "bạn" : studentName.Trim());
        var safeClass = string.IsNullOrWhiteSpace(className)
            ? "khóa học tiếng Anh của bạn"
            : $"lớp <strong>{WebUtility.HtmlEncode(className.Trim())}</strong>";

        var subject = $"Chào mừng {safeName} đến với HELIX";
        var preheader = "Tài khoản học tập tiếng Anh của bạn tại HELIX đã được khởi tạo thành công.";

        var content = $@"
<p style=""margin: 0 0 16px 0; font-size: 15px; line-height: 1.6; color: #1e293b;"">
    Xin chào <strong>{safeName}</strong>,
</p>
<p style=""margin: 0 0 16px 0; font-size: 15px; line-height: 1.6; color: #334155;"">
    Tài khoản học tập của bạn đã được tạo. Bạn đã được xếp vào {safeClass}.
</p>
<div style=""background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 16px; margin: 20px 0;"">
    <p style=""margin: 0 0 8px 0; font-size: 13px; font-weight: 700; color: #475569; text-transform: uppercase; letter-spacing: 0.5px;"">
        Bước tiếp theo dành cho bạn:
    </p>
    <ul style=""margin: 0; padding-left: 20px; font-size: 14px; color: #334155; line-height: 1.6;"">
        <li style=""margin-bottom: 6px;"">Đăng nhập để hoàn thiện hồ sơ học tập và làm bài kiểm tra xếp lớp.</li>
        <li style=""margin-bottom: 6px;"">Kiểm tra thời khóa biểu và các buổi học được phân công.</li>
        <li>Tương tác và trao đổi cùng Mentor phụ trách lớp.</li>
    </ul>
</div>
<p style=""margin: 0; font-size: 14px; line-height: 1.6; color: #64748b;"">
    Chúc bạn có một hành trình học tập tiếng Anh thật nhiều niềm vui và tiến bộ vượt bậc!
</p>";

        return (subject, Layout("Chào mừng đến với HELIX", "THÔNG BÁO HỌC TẬP", content, preheader));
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
        var preheader = $"Tài khoản {safeRole} của bạn trên hệ thống HELIX đã sẵn sàng.";

        var content = $@"
<p style=""margin: 0 0 16px 0; font-size: 15px; line-height: 1.6; color: #1e293b;"">
    Xin chào <strong>{safeName}</strong>,
</p>
<p style=""margin: 0 0 16px 0; font-size: 15px; line-height: 1.6; color: #334155;"">
    Quản trị viên đã tạo cho bạn một tài khoản <strong>{safeRole}</strong> trên hệ thống HELIX.
</p>
<div style=""background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 16px; margin: 20px 0;"">
    <table cellpadding=""0"" cellspacing=""0"" border=""0"" style=""width: 100%; font-size: 14px;"">
        <tr>
            <td style=""padding: 6px 0; color: #64748b; width: 140px;"">Họ và tên:</td>
            <td style=""padding: 6px 0; color: #0f172a; font-weight: 600;"">{safeName}</td>
        </tr>
        <tr>
            <td style=""padding: 6px 0; color: #64748b;"">Vai trò:</td>
            <td style=""padding: 6px 0; color: #1d4ed8; font-weight: 700;"">{safeRole}</td>
        </tr>
        <tr>
            <td style=""padding: 6px 0; color: #64748b;"">Trạng thái:</td>
            <td style=""padding: 6px 0; color: #059669; font-weight: 600;"">● Hoạt động (Active)</td>
        </tr>
    </table>
</div>
<div style=""background-color: #fefce8; border-left: 4px solid #eab308; padding: 12px 16px; border-radius: 4px; margin: 20px 0;"">
    <p style=""margin: 0; font-size: 13px; color: #854d0e; line-height: 1.5;"">
        <strong>Lưu ý bảo mật (BR-04):</strong> Mật khẩu ban đầu được quản trị viên bàn giao riêng qua kênh an toàn và không bao giờ được gửi qua email. Vui lòng đổi mật khẩu ngay sau khi đăng nhập lần đầu.
    </p>
</div>
<p style=""margin: 0; font-size: 14px; line-height: 1.6; color: #64748b;"">
    Hãy đăng nhập bằng địa chỉ email này và mật khẩu tạm được cung cấp riêng để bắt đầu.
</p>";

        return (subject, Layout("Tài khoản đã được tạo", "THÔNG BÁO TÀI KHOẢN", content, preheader));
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
        var preheader = $"Thư mời kích hoạt tài khoản {safeRole} tại HELIX. Liên kết có hiệu lực trong 72 giờ.";

        var content = $@"
<p style=""margin: 0 0 16px 0; font-size: 15px; line-height: 1.6; color: #1e293b;"">
    Xin chào <strong>{safeName}</strong>,
</p>
<p style=""margin: 0 0 16px 0; font-size: 15px; line-height: 1.6; color: #334155;"">
    Quản trị viên đã tạo cho bạn một tài khoản <strong>{safeRole}</strong> trên hệ thống HELIX với địa chỉ email <strong>{safeEmail}</strong>.
</p>
<div style=""background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 16px; margin: 20px 0;"">
    <table cellpadding=""0"" cellspacing=""0"" border=""0"" style=""width: 100%; font-size: 14px;"">
        <tr>
            <td style=""padding: 6px 0; color: #64748b; width: 140px;"">Họ và tên:</td>
            <td style=""padding: 6px 0; color: #0f172a; font-weight: 600;"">{safeName}</td>
        </tr>
        <tr>
            <td style=""padding: 6px 0; color: #64748b;"">Email đăng nhập:</td>
            <td style=""padding: 6px 0; color: #0f172a; font-weight: 600;"">{safeEmail}</td>
        </tr>
        <tr>
            <td style=""padding: 6px 0; color: #64748b;"">Vai trò hệ thống:</td>
            <td style=""padding: 6px 0; color: #1d4ed8; font-weight: 700;"">{safeRole}</td>
        </tr>
        <tr>
            <td style=""padding: 6px 0; color: #64748b;"">Thời hạn kích hoạt:</td>
            <td style=""padding: 6px 0; color: #d97706; font-weight: 600;"">72 giờ (BR-03)</td>
        </tr>
    </table>
</div>
<p style=""margin: 0 0 16px 0; font-size: 15px; line-height: 1.6; color: #334155;"">
    Để bắt đầu sử dụng, vui lòng bấm nút bên dưới để thiết lập mật khẩu:
</p>
<table cellpadding=""0"" cellspacing=""0"" border=""0"" style=""margin: 28px auto;"">
    <tr>
        <td align=""center"" bgcolor=""#1d4ed8"" style=""border-radius: 8px; box-shadow: 0 4px 12px rgba(29, 78, 216, 0.25);"">
            <a href=""{safeUrl}"" target=""_blank""
               style=""display: inline-block; padding: 14px 32px; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; font-size: 14px; font-weight: 700; color: #ffffff; text-decoration: none; border-radius: 8px; letter-spacing: 0.3px;"">
                Thiết lập mật khẩu
            </a>
        </td>
    </tr>
</table>
<div style=""background-color: #f8fafc; border: 1px dashed #cbd5e1; border-radius: 8px; padding: 12px 16px; margin: 24px 0;"">
    <p style=""margin: 0 0 6px 0; font-size: 11px; color: #64748b; font-weight: 600; text-transform: uppercase; letter-spacing: 0.5px;"">Nếu nút trên không hoạt động, bạn có thể dán đường link sau vào trình duyệt:</p>
    <p style=""margin: 0; font-size: 12px; color: #1d4ed8; word-break: break-all; line-height: 1.4;"">
        <a href=""{safeUrl}"" target=""_blank"" style=""color: #1d4ed8; text-decoration: underline;"">{safeUrl}</a>
    </p>
</div>
<p style=""color:#6b7280;font-size:13px;margin: 16px 0 0 0;"">
    Liên kết này có hiệu lực trong <strong>72 giờ</strong>. Nếu hết hạn, hãy liên hệ quản trị viên để được gửi lại.
</p>";

        return (subject, Layout("Kích hoạt tài khoản", "THƯ MỜI KÍCH HOẠT", content, preheader));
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
        var preheader = "Yêu cầu đặt lại mật khẩu cho tài khoản HELIX của bạn. Liên kết có hiệu lực trong 15 phút.";

        var content = $@"
<p style=""margin: 0 0 16px 0; font-size: 15px; line-height: 1.6; color: #1e293b;"">
    Xin chào <strong>{safeName}</strong>,
</p>
<p style=""margin: 0 0 16px 0; font-size: 15px; line-height: 1.6; color: #334155;"">
    Chúng tôi nhận được yêu cầu đặt lại mật khẩu cho tài khoản HELIX với địa chỉ email <strong>{safeEmail}</strong>.
</p>
<p style=""margin: 0 0 16px 0; font-size: 15px; line-height: 1.6; color: #334155;"">
    Vui lòng bấm nút bên dưới để tiến hành đặt mật khẩu mới:
</p>
<table cellpadding=""0"" cellspacing=""0"" border=""0"" style=""margin: 28px auto;"">
    <tr>
        <td align=""center"" bgcolor=""#1d4ed8"" style=""border-radius: 8px; box-shadow: 0 4px 12px rgba(29, 78, 216, 0.25);"">
            <a href=""{safeUrl}"" target=""_blank""
               style=""display: inline-block; padding: 14px 32px; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; font-size: 14px; font-weight: 700; color: #ffffff; text-decoration: none; border-radius: 8px; letter-spacing: 0.3px;"">
                Đặt lại mật khẩu
            </a>
        </td>
    </tr>
</table>
<div style=""background-color: #fef2f2; border-left: 4px solid #ef4444; padding: 12px 16px; border-radius: 4px; margin: 20px 0;"">
    <p style=""color:#b91c1c;font-size:13px;font-weight:bold;margin:0 0 4px 0;"">
        Liên kết này chỉ có hiệu lực trong vòng <strong>15 phút</strong> và chỉ sử dụng được <strong>một lần</strong> (BR-02).
    </p>
    <p style=""color:#6b7280;font-size:12px;margin:0;"">
        Nếu bạn không gửi yêu cầu này, vui lòng bỏ qua email. Mật khẩu hiện tại của bạn vẫn được giữ nguyên an toàn.
    </p>
</div>
<div style=""background-color: #f8fafc; border: 1px dashed #cbd5e1; border-radius: 8px; padding: 12px 16px; margin: 24px 0;"">
    <p style=""margin: 0 0 6px 0; font-size: 11px; color: #64748b; font-weight: 600; text-transform: uppercase; letter-spacing: 0.5px;"">Nếu nút trên không hoạt động, dán đường link sau vào trình duyệt:</p>
    <p style=""margin: 0; font-size: 12px; color: #1d4ed8; word-break: break-all; line-height: 1.4;"">
        <a href=""{safeUrl}"" target=""_blank"" style=""color: #1d4ed8; text-decoration: underline;"">{safeUrl}</a>
    </p>
</div>";

        return (subject, Layout("Đặt lại mật khẩu", "BẢO MẬT & MẬT KHẨU", content, preheader));
    }

    private static string Layout(string title, string badge, string content, string? preheader = null)
    {
        var safePreheader = WebUtility.HtmlEncode(preheader ?? title);
        return $@"<!DOCTYPE html PUBLIC ""-//W3C//DTD XHTML 1.0 Transitional//EN"" ""http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd"">
<html xmlns=""http://www.w3.org/1999/xhtml"" lang=""vi"">
<head>
    <meta http-equiv=""Content-Type"" content=""text/html; charset=UTF-8"" />
    <meta name=""viewport"" content=""width=device-width, initial-scale=1.0"" />
    <title>{title}</title>
</head>
<body style=""margin: 0; padding: 0; background-color: #f1f5f9; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; -webkit-font-smoothing: antialiased; color: #1e293b;"">
    <!-- Preheader for email clients -->
    <div style=""display: none; font-size: 1px; color: #ffffff; line-height: 1px; max-height: 0px; max-width: 0px; opacity: 0; overflow: hidden;"">
        {safePreheader}
    </div>

    <!-- Wrapper table -->
    <table width=""100%"" cellpadding=""0"" cellspacing=""0"" border=""0"" style=""background-color: #f1f5f9; padding: 32px 16px;"">
        <tr>
            <td align=""center"">
                <!-- Main Container Card -->
                <table width=""100%"" cellpadding=""0"" cellspacing=""0"" border=""0"" style=""max-width: 580px; background-color: #ffffff; border-radius: 16px; overflow: hidden; border: 1px solid #e2e8f0; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.04);"">
                    <!-- Brand Header -->
                    <tr>
                        <td style=""background: linear-gradient(135deg, #0f172a 0%, #1e3a8a 100%); padding: 28px 32px; text-align: left;"">
                            <table width=""100%"" cellpadding=""0"" cellspacing=""0"" border=""0"">
                                <tr>
                                    <td>
                                        <div style=""font-size: 26px; font-weight: 900; letter-spacing: 1px; color: #ffffff; line-height: 1;"">
                                            HELIX
                                        </div>
                                        <div style=""font-size: 11px; text-transform: uppercase; letter-spacing: 1.5px; color: #93c5fd; font-weight: 600; margin-top: 6px;"">
                                            Hope English Learning &amp; Intelligent eXperience
                                        </div>
                                    </td>
                                    <td align=""right"" style=""vertical-align: middle;"">
                                        <span style=""display: inline-block; background-color: rgba(255,255,255,0.12); color: #e2e8f0; font-size: 11px; font-weight: 600; padding: 4px 10px; border-radius: 20px; border: 1px solid rgba(255,255,255,0.2);"">
                                            Hope School × FPT
                                        </span>
                                    </td>
                                </tr>
                            </table>
                        </td>
                    </tr>
                    <!-- Color Accent Line -->
                    <tr>
                        <td style=""background: linear-gradient(90deg, #2563eb, #38bdf8); height: 4px; font-size: 0; line-height: 0;"">
                            &nbsp;
                        </td>
                    </tr>
                    <!-- Main Body -->
                    <tr>
                        <td style=""padding: 32px 32px 28px 32px;"">
                            <div style=""margin-bottom: 20px;"">
                                <span style=""display: inline-block; font-size: 11px; font-weight: 700; color: #1d4ed8; background-color: #dbeafe; padding: 3px 10px; border-radius: 12px; letter-spacing: 0.5px; text-transform: uppercase;"">
                                    {badge}
                                </span>
                                <h2 style=""margin: 12px 0 0 0; font-size: 20px; font-weight: 800; color: #0f172a; line-height: 1.3;"">
                                    {title}
                                </h2>
                            </div>

                            {content}
                        </td>
                    </tr>
                    <!-- Footer -->
                    <tr>
                        <td style=""background-color: #f8fafc; border-top: 1px solid #e2e8f0; padding: 24px 32px; text-align: center;"">
                            <p style=""margin: 0 0 6px 0; font-size: 12px; font-weight: 600; color: #475569;"">
                                Hệ thống Quản trị &amp; Học tập HELIX — Hope School &amp; FPT University
                            </p>
                            <p style=""margin: 0 0 10px 0; font-size: 12px; color: #64748b;"">
                                Hỗ trợ kỹ thuật: <a href=""mailto:support@helix.edu.vn"" style=""color: #2563eb; text-decoration: none;"">support@helix.edu.vn</a>
                            </p>
                            <p style=""margin: 0; font-size: 11px; color: #94a3b8; line-height: 1.5;"">
                                Email tự động — vui lòng không trả lời.<br />
                                &copy; 2026 HELIX Hope School. All rights reserved.
                            </p>
                        </td>
                    </tr>
                </table>
            </td>
        </tr>
    </table>
</body>
</html>";
    }
}

