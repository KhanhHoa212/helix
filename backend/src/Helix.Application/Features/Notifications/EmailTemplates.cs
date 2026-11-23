using System.Net;

namespace Helix.Application.Features.Notifications;

/// <summary>
/// Single source of truth for email wording and layout.
/// Feature handlers build (subject, body) here and send via <see cref="Contracts.Services.IEmailService"/>.
/// All user inputs are HTML-encoded — never interpolate raw strings into the body.
/// Follows enterprise email client guidelines (Gmail, Outlook, Apple Mail responsive layout).
/// Designed with HELIX soft brand tokens (#0d79c7) and clean, distraction-free typography.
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
<p style=""margin: 0 0 16px 0; font-size: 15px; line-height: 1.6; color: #334155;"">
    Xin chào <strong>{safeName}</strong>,
</p>
<p style=""margin: 0 0 16px 0; font-size: 15px; line-height: 1.6; color: #334155;"">
    Chúc mừng bạn đã gia nhập hệ thống học tập <strong>HELIX</strong>! Bạn đã được xếp vào {safeClass}.
</p>
<div style=""background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 16px; margin: 20px 0;"">
    <p style=""margin: 0 0 8px 0; font-size: 13px; font-weight: 700; color: #475569; text-transform: uppercase; letter-spacing: 0.5px;"">
        Gợi ý các bước tiếp theo:
    </p>
    <ul style=""margin: 0; padding-left: 20px; font-size: 14px; color: #334155; line-height: 1.6;"">
        <li style=""margin-bottom: 6px;"">Đăng nhập để hoàn thiện hồ sơ học tập và làm bài đánh giá xếp lớp.</li>
        <li style=""margin-bottom: 6px;"">Kiểm tra thời khóa biểu và các buổi học sắp tới.</li>
        <li>Kết nối và trao đổi cùng Mentor phụ trách lớp.</li>
    </ul>
</div>
<p style=""margin: 0; font-size: 14px; line-height: 1.6; color: #64748b;"">
    Chúc bạn có một hành trình học tập tiếng Anh thật nhiều niềm vui và tiến bộ vượt bậc!
</p>";

        return (subject, Layout("Chào mừng đến với HELIX", "Thông báo học tập", content, preheader));
    }

    /// <summary>
    /// Account-provisioning email for admin-created accounts. Never includes a
    /// password — the temporary credential is handed over out-of-band.
    /// </summary>
    public static (string Subject, string HtmlBody) AccountCreated(string fullName, string roleName)
    {
        var safeName = WebUtility.HtmlEncode(string.IsNullOrWhiteSpace(fullName) ? "bạn" : fullName.Trim());
        var role = string.IsNullOrWhiteSpace(roleName) ? "thành viên" : roleName.Trim();
        var safeRole = WebUtility.HtmlEncode(role);

        var subject = "Tài khoản HELIX của bạn đã được tạo";
        // Plain text: Layout encodes the preheader once.
        var preheader = $"Tài khoản {role} của bạn trên hệ thống HELIX đã sẵn sàng.";

        var content = $@"
<p style=""margin: 0 0 16px 0; font-size: 15px; line-height: 1.6; color: #334155;"">
    Xin chào <strong>{safeName}</strong>,
</p>
<p style=""margin: 0 0 16px 0; font-size: 15px; line-height: 1.6; color: #334155;"">
    Quản trị viên đã khởi tạo cho bạn một tài khoản <strong>{safeRole}</strong> trên hệ thống học tập <strong>HELIX</strong>.
</p>
<div style=""background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 14px 16px; margin: 20px 0;"">
    <p style=""margin: 0 0 6px 0; font-size: 13px; font-weight: 600; color: #475569;"">
        Thông tin tài khoản:
    </p>
    <p style=""margin: 0; font-size: 14px; color: #334155; line-height: 1.6;"">
        • Họ và tên: <strong>{safeName}</strong><br />
        • Vai trò: <strong>{safeRole}</strong>
    </p>
</div>
<div style=""background-color: #eff8fe; border: 1px solid #bfdbfe; border-radius: 8px; padding: 12px 16px; margin: 20px 0;"">
    <p style=""margin: 0; font-size: 13px; color: #0c4a7a; line-height: 1.5;"">
        <strong>Lưu ý bảo mật:</strong> Mật khẩu ban đầu được quản trị viên bàn giao riêng qua kênh an toàn và không bao giờ gửi qua email. Vui lòng đổi mật khẩu ngay sau khi đăng nhập lần đầu.
    </p>
</div>
<p style=""margin: 0; font-size: 14px; line-height: 1.6; color: #64748b;"">
    Hãy đăng nhập bằng địa chỉ email này và mật khẩu được cung cấp riêng để bắt đầu.
</p>";

        return (subject, Layout("Tài khoản đã sẵn sàng", "Thông báo tài khoản", content, preheader));
    }

    /// <summary>
    /// Invitation for an account that is still <c>Pending</c> (admin invite, resend). The account
    /// only becomes usable, Google sign-in included, after the one-time link (72 h) sets a password.
    /// Imported students are already Active: they get <see cref="ImportedStudentAccountReady"/>.
    /// </summary>
    public static (string Subject, string HtmlBody) AccountActivation(
        string fullName, string email, string activationUrl, string? roleName = "Học viên")
    {
        var safeName = WebUtility.HtmlEncode(string.IsNullOrWhiteSpace(fullName) ? "bạn" : fullName.Trim());
        var safeEmail = WebUtility.HtmlEncode(email);
        var safeUrl = WebUtility.HtmlEncode(activationUrl);
        var role = string.IsNullOrWhiteSpace(roleName) ? "học viên" : roleName.Trim();
        var safeRole = WebUtility.HtmlEncode(role);

        var subject = "Kích hoạt tài khoản HELIX của bạn";
        // Plain text: Layout encodes the preheader once.
        var preheader = $"Thư mời kích hoạt tài khoản {role} tại HELIX. Liên kết có hiệu lực trong 72 giờ.";

        var content = $@"
<p style=""margin: 0 0 16px 0; font-size: 15px; line-height: 1.6; color: #334155;"">
    Xin chào <strong>{safeName}</strong>,
</p>
<p style=""margin: 0 0 20px 0; font-size: 15px; line-height: 1.6; color: #334155;"">
    Tài khoản <strong>{safeRole}</strong> của bạn trên hệ thống <strong>HELIX</strong> ({safeEmail}) đã được khởi tạo. Vui lòng nhấn nút bên dưới để thiết lập mật khẩu và bắt đầu sử dụng:
</p>
<table cellpadding=""0"" cellspacing=""0"" border=""0"" style=""margin: 24px auto;"">
    <tr>
        <td align=""center"" style=""border-radius: 8px; background-color: #0d79c7;"">
            <a href=""{safeUrl}"" target=""_blank"" rel=""noopener noreferrer""
               style=""display: inline-block; padding: 13px 32px; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; font-size: 14px; font-weight: 600; color: #ffffff; text-decoration: none; border-radius: 8px;"">
                Thiết lập mật khẩu &amp; Kích hoạt
            </a>
        </td>
    </tr>
</table>
<div style=""background-color: #eff8fe; border: 1px solid #bfdbfe; border-radius: 8px; padding: 12px 16px; margin: 24px 0 16px 0;"">
    <p style=""margin: 0; font-size: 13px; color: #0c4a7a; line-height: 1.5;"">
        <strong>Thời hạn:</strong> Liên kết này có hiệu lực trong vòng <strong>72 giờ</strong>. Sau thời gian này, bạn hãy liên hệ quản trị viên để được gửi lại thư mời.
    </p>
</div>
<div style=""background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 10px 14px; margin: 16px 0 0 0;"">
    <p style=""margin: 0 0 4px 0; font-size: 11px; color: #64748b; font-weight: 500;"">Nếu nút bấm trên không hoạt động, bạn có thể sao chép liên kết sau vào trình duyệt:</p>
    <p style=""margin: 0; font-size: 12px; color: #0d79c7; word-break: break-all; line-height: 1.4;"">
        <a href=""{safeUrl}"" target=""_blank"" rel=""noopener noreferrer"" style=""color: #0d79c7; text-decoration: underline;"">{safeUrl}</a>
    </p>
</div>";

        return (subject, Layout("Kích hoạt tài khoản", "Thư mời kích hoạt", content, preheader));
    }

    /// <summary>
    /// Welcome for a student account created <c>Active</c> by an import (admin bulk import, or a
    /// Hope School batch approved by a Coordinator) and, when a class is given, already enrolled
    /// in it. Google sign-in works at once; the 72 h link only sets an optional password, and
    /// "Quên mật khẩu" issues a new one after it expires (password reset does not depend on status).
    /// </summary>
    public static (string Subject, string HtmlBody) ImportedStudentAccountReady(
        string fullName, string email, string setupPasswordUrl, string? className = null)
    {
        var safeName = WebUtility.HtmlEncode(string.IsNullOrWhiteSpace(fullName) ? "bạn" : fullName.Trim());
        var safeEmail = WebUtility.HtmlEncode(email);
        var safeUrl = WebUtility.HtmlEncode(setupPasswordUrl);
        const string role = "Học viên";
        var safeRole = WebUtility.HtmlEncode(role);
        // Raw for the subject (a plain-text header) and the preheader (Layout encodes it);
        // encoded only where it is written into the HTML body.
        var classLabel = string.IsNullOrWhiteSpace(className) ? null : className.Trim();
        var safeClass = classLabel is null ? null : WebUtility.HtmlEncode(classLabel);

        var subject = classLabel != null
            ? $"Tài khoản HELIX của bạn đã sẵn sàng — Lớp {classLabel}"
            : "Tài khoản HELIX của bạn đã được kích hoạt";

        var preheader = classLabel != null
            ? $"Tài khoản {role} của bạn đã được kích hoạt và ghi danh vào lớp {classLabel}."
            : $"Tài khoản {role} của bạn tại HELIX đã được kích hoạt thành công.";

        var classAnnouncement = safeClass != null
            ? $@"Chúc mừng bạn! Tài khoản <strong>{safeRole}</strong> của bạn trên hệ thống <strong>HELIX</strong> ({safeEmail}) đã được kích hoạt thành công và bạn đã được ghi danh vào lớp <strong>{safeClass}</strong>."
            : $@"Tài khoản <strong>{safeRole}</strong> của bạn trên hệ thống <strong>HELIX</strong> ({safeEmail}) đã được kích hoạt thành công.";

        var content = $@"
<p style=""margin: 0 0 16px 0; font-size: 15px; line-height: 1.6; color: #334155;"">
    Xin chào <strong>{safeName}</strong>,
</p>
<p style=""margin: 0 0 20px 0; font-size: 15px; line-height: 1.6; color: #334155;"">
    {classAnnouncement}
</p>
<div style=""background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 16px; margin: 20px 0;"">
    <p style=""margin: 0 0 12px 0; font-size: 13px; font-weight: 700; color: #475569; text-transform: uppercase; letter-spacing: 0.5px;"">
        Hướng dẫn đăng nhập vào hệ thống:
    </p>
    <div style=""margin-bottom: 12px; font-size: 14px; color: #334155; line-height: 1.6;"">
        <strong style=""color: #0d79c7;"">Cách 1: Đăng nhập nhanh bằng Google (Khuyên dùng)</strong><br />
        Nếu địa chỉ email này liên kết với tài khoản Google (Gmail), bạn chỉ cần mở trang đăng nhập HELIX và chọn <strong>""Đăng nhập bằng Google""</strong> để vào học ngay mà không cần tạo mật khẩu.
    </div>
    <div style=""font-size: 14px; color: #334155; line-height: 1.6;"">
        <strong style=""color: #0d79c7;"">Cách 2: Thiết lập mật khẩu riêng (Tùy chọn)</strong><br />
        Nếu bạn muốn đăng nhập bằng cách nhập địa chỉ email và mật khẩu thông thường, vui lòng nhấn nút bên dưới để thiết lập mật khẩu cá nhân:
    </div>
</div>
<table cellpadding=""0"" cellspacing=""0"" border=""0"" style=""margin: 24px auto;"">
    <tr>
        <td align=""center"" style=""border-radius: 8px; background-color: #0d79c7;"">
            <a href=""{safeUrl}"" target=""_blank"" rel=""noopener noreferrer""
               style=""display: inline-block; padding: 13px 32px; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; font-size: 14px; font-weight: 600; color: #ffffff; text-decoration: none; border-radius: 8px;"">
                Thiết lập mật khẩu
            </a>
        </td>
    </tr>
</table>
<div style=""background-color: #eff8fe; border: 1px solid #bfdbfe; border-radius: 8px; padding: 12px 16px; margin: 24px 0 16px 0;"">
    <p style=""margin: 0; font-size: 13px; color: #0c4a7a; line-height: 1.5;"">
        <strong>Thời hạn liên kết:</strong> Liên kết thiết lập mật khẩu có hiệu lực trong vòng <strong>72 giờ</strong>. Bạn có thể bỏ qua liên kết này nếu sử dụng Đăng nhập bằng Google.
    </p>
    <p style=""margin: 8px 0 0 0; font-size: 13px; color: #0c4a7a; line-height: 1.5;"">
        Nếu liên kết đã hết hạn, hãy chọn <strong>""Quên mật khẩu""</strong> trên trang đăng nhập HELIX và nhập địa chỉ email này để nhận liên kết mới.
    </p>
</div>
<div style=""background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 10px 14px; margin: 16px 0 0 0;"">
    <p style=""margin: 0 0 4px 0; font-size: 11px; color: #64748b; font-weight: 500;"">Nếu nút bấm trên không hoạt động, bạn có thể sao chép liên kết sau vào trình duyệt:</p>
    <p style=""margin: 0; font-size: 12px; color: #0d79c7; word-break: break-all; line-height: 1.4;"">
        <a href=""{safeUrl}"" target=""_blank"" rel=""noopener noreferrer"" style=""color: #0d79c7; text-decoration: underline;"">{safeUrl}</a>
    </p>
</div>";

        return (subject, Layout(safeClass != null ? "Thông báo kích hoạt tài khoản & Lớp học" : "Kích hoạt tài khoản", "Thông báo học tập", content, preheader));
    }

    /// <summary>
    /// An existing, already active student was placed in another class (e.g. a Hope School list
    /// approved by a Coordinator). No token: the student signs in as usual.
    /// </summary>
    public static (string Subject, string HtmlBody) StudentEnrolledInClass(
        string fullName, string className, string? courseName, string loginUrl)
    {
        var safeName = WebUtility.HtmlEncode(string.IsNullOrWhiteSpace(fullName) ? "bạn" : fullName.Trim());
        // Raw for the subject and preheader (plain text); encoded only inside the HTML body.
        var classLabel = className.Trim();
        var safeClass = WebUtility.HtmlEncode(classLabel);
        var safeCourse = string.IsNullOrWhiteSpace(courseName) ? null : WebUtility.HtmlEncode(courseName.Trim());
        var safeUrl = WebUtility.HtmlEncode(loginUrl);

        var subject = $"Bạn đã được xếp vào lớp {classLabel} trên HELIX";
        var preheader = $"Lớp {classLabel} đã xuất hiện trong tài khoản HELIX của bạn.";
        var courseText = safeCourse is null ? "" : $@" thuộc khóa học <strong>{safeCourse}</strong>";

        var content = $@"
<p style=""margin: 0 0 16px 0; font-size: 15px; line-height: 1.6; color: #334155;"">
    Xin chào <strong>{safeName}</strong>,
</p>
<p style=""margin: 0 0 20px 0; font-size: 15px; line-height: 1.6; color: #334155;"">
    Bạn vừa được xếp vào lớp <strong>{safeClass}</strong>{courseText}. Lớp học, lịch học và bài tập của lớp đã có trong tài khoản HELIX của bạn.
</p>
<table cellpadding=""0"" cellspacing=""0"" border=""0"" style=""margin: 24px auto;"">
    <tr>
        <td align=""center"" style=""border-radius: 8px; background-color: #0d79c7;"">
            <a href=""{safeUrl}"" target=""_blank"" rel=""noopener noreferrer""
               style=""display: inline-block; padding: 13px 32px; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; font-size: 14px; font-weight: 600; color: #ffffff; text-decoration: none; border-radius: 8px;"">
                Đăng nhập HELIX
            </a>
        </td>
    </tr>
</table>
<div style=""background-color: #eff8fe; border: 1px solid #bfdbfe; border-radius: 8px; padding: 12px 16px; margin: 24px 0 16px 0;"">
    <p style=""margin: 0; font-size: 13px; color: #0c4a7a; line-height: 1.5;"">
        Hãy đăng nhập như thường lệ (Google hoặc email và mật khẩu). Nếu quên mật khẩu, chọn <strong>""Quên mật khẩu""</strong> trên trang đăng nhập.
    </p>
</div>
<div style=""background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 10px 14px; margin: 16px 0 0 0;"">
    <p style=""margin: 0 0 4px 0; font-size: 11px; color: #64748b; font-weight: 500;"">Nếu nút bấm trên không hoạt động, bạn có thể sao chép liên kết sau vào trình duyệt:</p>
    <p style=""margin: 0; font-size: 12px; color: #0d79c7; word-break: break-all; line-height: 1.4;"">
        <a href=""{safeUrl}"" target=""_blank"" rel=""noopener noreferrer"" style=""color: #0d79c7; text-decoration: underline;"">{safeUrl}</a>
    </p>
</div>";

        return (subject, Layout("Bạn có lớp học mới", "Thông báo học tập", content, preheader));
    }

    /// <summary>
    /// Password reset email for forgotten credentials (15-minute expiry).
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
<p style=""margin: 0 0 16px 0; font-size: 15px; line-height: 1.6; color: #334155;"">
    Xin chào <strong>{safeName}</strong>,
</p>
<p style=""margin: 0 0 20px 0; font-size: 15px; line-height: 1.6; color: #334155;"">
    Chúng tôi nhận được yêu cầu đặt lại mật khẩu cho tài khoản HELIX của bạn (<strong>{safeEmail}</strong>).
</p>
<p style=""margin: 0 0 24px 0; font-size: 15px; line-height: 1.6; color: #334155;"">
    Vui lòng nhấn nút bên dưới để tiến hành tạo mật khẩu mới:
</p>
<table cellpadding=""0"" cellspacing=""0"" border=""0"" style=""margin: 24px auto;"">
    <tr>
        <td align=""center"" style=""border-radius: 8px; background-color: #0d79c7;"">
            <a href=""{safeUrl}"" target=""_blank"" rel=""noopener noreferrer""
               style=""display: inline-block; padding: 13px 32px; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; font-size: 14px; font-weight: 600; color: #ffffff; text-decoration: none; border-radius: 8px;"">
                Đặt lại mật khẩu
            </a>
        </td>
    </tr>
</table>
<div style=""background-color: #eff8fe; border: 1px solid #bfdbfe; border-radius: 8px; padding: 12px 16px; margin: 24px 0 16px 0;"">
    <p style=""margin: 0 0 4px 0; font-size: 13px; font-weight: 600; color: #0c4a7a;"">
        Lưu ý bảo mật:
    </p>
    <p style=""margin: 0; font-size: 13px; color: #334155; line-height: 1.5;"">
        Liên kết này chỉ có hiệu lực trong vòng <strong>15 phút</strong>. Nếu bạn không gửi yêu cầu này, bạn có thể an tâm bỏ qua email, mật khẩu hiện tại vẫn được giữ nguyên an toàn.
    </p>
</div>
<div style=""background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 10px 14px; margin: 16px 0 0 0;"">
    <p style=""margin: 0 0 4px 0; font-size: 11px; color: #64748b; font-weight: 500;"">Nếu nút bấm trên không hoạt động, bạn có thể sao chép liên kết sau vào trình duyệt:</p>
    <p style=""margin: 0; font-size: 12px; color: #0d79c7; word-break: break-all; line-height: 1.4;"">
        <a href=""{safeUrl}"" target=""_blank"" rel=""noopener noreferrer"" style=""color: #0d79c7; text-decoration: underline;"">{safeUrl}</a>
    </p>
</div>";

        return (subject, Layout("Đặt lại mật khẩu", "Bảo mật tài khoản", content, preheader));
    }

    /// <summary>
    /// Security notice after the account owner changed (or first set) their password from the
    /// profile page. Contains no link or secret: a stranger reading it learns nothing usable.
    /// </summary>
    public static (string Subject, string HtmlBody) PasswordChanged(
        string fullName, string email, DateTimeOffset changedAtUtc, bool firstPassword)
    {
        var safeName = WebUtility.HtmlEncode(string.IsNullOrWhiteSpace(fullName) ? "bạn" : fullName.Trim());
        var safeEmail = WebUtility.HtmlEncode(email);
        // Vietnam has no daylight saving time: UTC+7 all year.
        var localTime = changedAtUtc.ToOffset(TimeSpan.FromHours(7))
            .ToString("HH:mm 'ngày' dd/MM/yyyy", System.Globalization.CultureInfo.InvariantCulture);
        var safeTime = WebUtility.HtmlEncode(localTime);

        var action = firstPassword ? "thiết lập mật khẩu" : "đổi mật khẩu";
        var subject = firstPassword
            ? "Mật khẩu HELIX của bạn đã được thiết lập"
            : "Mật khẩu HELIX của bạn đã được thay đổi";
        // Plain text: Layout encodes the preheader once.
        var preheader = $"Tài khoản HELIX của bạn vừa {action} lúc {localTime}.";

        var content = $@"
<p style=""margin: 0 0 16px 0; font-size: 15px; line-height: 1.6; color: #334155;"">
    Xin chào <strong>{safeName}</strong>,
</p>
<p style=""margin: 0 0 20px 0; font-size: 15px; line-height: 1.6; color: #334155;"">
    Tài khoản HELIX của bạn (<strong>{safeEmail}</strong>) vừa {action} lúc <strong>{safeTime}</strong> (giờ Việt Nam).
    Các thiết bị khác đã được đăng xuất.
</p>
<div style=""background-color: #fff7ed; border: 1px solid #fed7aa; border-radius: 8px; padding: 12px 16px; margin: 20px 0;"">
    <p style=""margin: 0 0 4px 0; font-size: 13px; font-weight: 600; color: #9a3412;"">
        Không phải bạn thực hiện?
    </p>
    <p style=""margin: 0; font-size: 13px; color: #334155; line-height: 1.5;"">
        Hãy dùng chức năng <strong>Quên mật khẩu</strong> trên trang đăng nhập để đặt lại mật khẩu ngay, và báo cho quản trị viên HELIX.
    </p>
</div>
<p style=""margin: 0; font-size: 14px; line-height: 1.6; color: #64748b;"">
    Nếu chính bạn đã thực hiện thay đổi này, bạn không cần làm gì thêm.
</p>";

        return (subject, Layout(firstPassword ? "Đã thiết lập mật khẩu" : "Đã đổi mật khẩu", "Bảo mật tài khoản", content, preheader));
    }

    private static string Layout(string title, string badge, string content, string? preheader = null)
    {
        var safePreheader = WebUtility.HtmlEncode(preheader ?? title);
        var safeBadge = WebUtility.HtmlEncode(badge);
        var safeTitle = WebUtility.HtmlEncode(title);

        return $@"<!DOCTYPE html PUBLIC ""-//W3C//DTD XHTML 1.0 Transitional//EN"" ""http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd"">
<html xmlns=""http://www.w3.org/1999/xhtml"" lang=""vi"">
<head>
    <meta http-equiv=""Content-Type"" content=""text/html; charset=UTF-8"" />
    <meta name=""viewport"" content=""width=device-width, initial-scale=1.0"" />
    <title>{safeTitle}</title>
</head>
<body style=""margin: 0; padding: 0; background-color: #f8fafc; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; -webkit-font-smoothing: antialiased; color: #334155;"">
    <!-- Preheader for email clients -->
    <div style=""display: none; font-size: 1px; color: #ffffff; line-height: 1px; max-height: 0px; max-width: 0px; opacity: 0; overflow: hidden;"">
        {safePreheader}
    </div>

    <!-- Wrapper table -->
    <table width=""100%"" cellpadding=""0"" cellspacing=""0"" border=""0"" style=""background-color: #f8fafc; padding: 32px 16px;"">
        <tr>
            <td align=""center"">
                <!-- Main Container Card -->
                <table width=""100%"" cellpadding=""0"" cellspacing=""0"" border=""0"" style=""max-width: 560px; background-color: #ffffff; border-radius: 12px; overflow: hidden; border: 1px solid #e2e8f0; box-shadow: 0 2px 8px rgba(0,0,0,0.03);"">
                    <!-- Brand Header: Clean, white, educational -->
                    <tr>
                        <td style=""padding: 24px 32px 18px 32px; border-bottom: 1px solid #f1f5f9;"">
                            <table width=""100%"" cellpadding=""0"" cellspacing=""0"" border=""0"">
                                <tr>
                                    <td>
                                        <span style=""font-size: 22px; font-weight: 800; color: #0d79c7; letter-spacing: 0.5px; vertical-align: middle;"">HELIX</span>
                                        <span style=""font-size: 13px; color: #cbd5e1; margin: 0 8px; vertical-align: middle;"">|</span>
                                        <span style=""font-size: 13px; color: #64748b; font-weight: 500; vertical-align: middle;"">Hope School</span>
                                    </td>
                                    <td align=""right"" style=""vertical-align: middle;"">
                                        <span style=""display: inline-block; font-size: 11px; font-weight: 600; color: #0d79c7; background-color: #eff8fe; padding: 3px 10px; border-radius: 12px; border: 1px solid #bfdbfe;"">
                                            {safeBadge}
                                        </span>
                                    </td>
                                </tr>
                            </table>
                        </td>
                    </tr>
                    <!-- Main Body -->
                    <tr>
                        <td style=""padding: 28px 32px 24px 32px;"">
                            <h2 style=""margin: 0 0 16px 0; font-size: 20px; font-weight: 700; color: #0f172a; line-height: 1.35;"">
                                {safeTitle}
                            </h2>
                            {content}
                        </td>
                    </tr>
                    <!-- Footer: Compact & Trustworthy -->
                    <tr>
                        <td style=""background-color: #f8fafc; border-top: 1px solid #f1f5f9; padding: 20px 32px; text-align: center;"">
                            <p style=""margin: 0 0 6px 0; font-size: 12px; font-weight: 600; color: #475569;"">
                                Hệ thống Quản trị &amp; Học tập HELIX — Hope School &amp; FPT University
                            </p>
                            <p style=""margin: 0 0 8px 0; font-size: 12px; color: #64748b;"">
                                Hỗ trợ: <a href=""mailto:support@helix.edu.vn"" style=""color: #0d79c7; text-decoration: none; font-weight: 500;"">support@helix.edu.vn</a>
                            </p>
                            <p style=""margin: 0; font-size: 11px; color: #94a3b8; line-height: 1.5;"">
                                Email tự động — vui lòng không trả lời thư này.<br />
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
