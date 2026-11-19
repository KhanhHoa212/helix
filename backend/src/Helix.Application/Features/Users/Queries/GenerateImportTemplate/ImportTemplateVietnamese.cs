namespace Helix.Application.Features.Users.Queries.GenerateImportTemplate;

// Export instructions only; worksheet names, data headers and examples remain stable.
internal static class ImportTemplateVietnamese
{
    private static readonly IReadOnlyDictionary<string, string> Copy = new Dictionary<string, string>
    {
        ["HELIX — Student Import Template Instructions"] = "HELIX — Hướng dẫn mẫu danh sách học viên",
        ["GENERAL RULES"] = "QUY TẮC CHUNG",
        ["• Enter student data in the 'Students' sheet only."] = "• Chỉ nhập thông tin học viên vào trang tính 'Students'.",
        ["• Do NOT rename, reorder, or delete the column headers."] = "• Giữ nguyên tên và thứ tự các cột; không xóa cột.",
        ["• Delete the 2 sample rows before importing your data."] = "• Xóa 2 dòng ví dụ trước khi nhập dữ liệu của bạn.",
        ["• Maximum 500 rows per import."] = "• Mỗi danh sách có tối đa 500 học viên.",
        ["• Student accounts are created only after a Coordinator or Admin approves the entire list."] = "• Tài khoản học viên chỉ được tạo sau khi Điều phối viên hoặc Quản trị viên duyệt toàn bộ danh sách.",
        ["• All imported students will receive role = Student and status = Pending."] = "• Tài khoản được tạo có vai trò Học viên và trạng thái Chờ kích hoạt.",
        ["• Activation emails are queued after approval. Contact an Admin if an email needs to be resent."] = "• Email kích hoạt được xếp hàng gửi sau khi duyệt. Liên hệ Quản trị viên nếu cần gửi lại email.",
        ["• Each student will receive an activation email to set up their password."] = "• Học viên nhận email kích hoạt để thiết lập mật khẩu.",
        ["COLUMN DETAILS"] = "CHI TIẾT CÁC CỘT",
        ["Column"] = "Cột",
        ["Required"] = "Bắt buộc",
        ["Rules"] = "Quy tắc",
        ["Example"] = "Ví dụ",
        ["Yes"] = "Có",
        ["No"] = "Không",
        ["1–150 characters. Cannot be empty."] = "Từ 1 đến 150 ký tự. Không được để trống.",
        ["Valid email format. Max 150 chars. Must be unique (not already in system and not duplicated in file)."] = "Email đúng định dạng, tối đa 150 ký tự; chưa có trong hệ thống và không trùng trong tệp.",
        ["Vietnamese format (0901234567) or international (+84901234567). Max 20 chars."] = "Số Việt Nam (0901234567) hoặc quốc tế (+84901234567), tối đa 20 ký tự.",
        ["WHAT HAPPENS AFTER IMPORT?"] = "CÁC BƯỚC XỬ LÝ DANH SÁCH",
        ["1. The Hope School representative uploads this file on the Student Import page."] = "1. Đại diện Hope School tải tệp lên trang Gửi danh sách học viên.",
        ["1. Admin uploads this file on the Bulk Import page."] = "1. Quản trị viên tải tệp lên trang Nhập danh sách.",
        ["2. System validates every row and shows a preview."] = "2. Hệ thống kiểm tra từng dòng và hiển thị dữ liệu xem trước.",
        ["3. Correct every error before submitting the entire list for review. Emails must also be absent from other pending lists."] = "3. Sửa hết lỗi rồi gửi toàn bộ danh sách chờ duyệt. Email không được trùng với danh sách khác đang chờ duyệt.",
        ["3. Admin reviews errors (if any) and confirms import for valid rows."] = "3. Quản trị viên xem các lỗi (nếu có) và xác nhận nhập những dòng hợp lệ.",
        ["4. A Coordinator or Admin reviews the whole list. Approval creates accounts where needed; existing accounts are not duplicated. Rejection creates no accounts."] = "4. Điều phối viên hoặc Quản trị viên xét duyệt toàn bộ danh sách. Khi duyệt, hệ thống tạo tài khoản nếu chưa có, không tạo trùng tài khoản đã tồn tại. Khi từ chối, không tạo tài khoản.",
        ["4. System creates student accounts with status = Pending."] = "4. Hệ thống tạo tài khoản học viên ở trạng thái Chờ kích hoạt.",
        ["5. Activation emails are queued for new accounts after approval. Students use the link to set their password. Contact an Admin if an email has not arrived."] = "5. Email kích hoạt được xếp hàng gửi cho tài khoản mới sau khi duyệt. Học viên mở liên kết để đặt mật khẩu. Liên hệ Quản trị viên nếu chưa nhận được email.",
        ["5. Each student receives an activation email with a link to set their password."] = "5. Học viên nhận email kích hoạt kèm liên kết thiết lập mật khẩu.",
        ["6. Student clicks the link, sets a password, and the account becomes Active."] = "6. Học viên mở liên kết, đặt mật khẩu và kích hoạt tài khoản.",
    };

    public static string Translate(string text) => Copy.GetValueOrDefault(text, text);
}
