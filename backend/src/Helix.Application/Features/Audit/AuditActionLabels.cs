namespace Helix.Application.Features.Audit;

/// <summary>
/// Vietnamese labels for audit action codes, shared by the CSV and XLSX exports so the
/// two formats can never drift apart. Exports are always Vietnamese regardless of the
/// UI language. The texts mirror <c>admin.audit.actions.*</c> / <c>admin.audit.entities.*</c>
/// in the frontend <c>vi.json</c>; <c>frontend/scripts/audit-labels.unit.test.mjs</c>
/// fails when they drift. Action codes are persisted in append-only audit rows and must
/// never be renamed; actions that are no longer emitted keep a label because historical
/// rows still carry them. <c>AuditActionLabelCoverageTests</c> guards that every emitted
/// action has an entry here.
/// </summary>
internal static class AuditActionLabels
{
    private static readonly Dictionary<string, string> Labels = new()
    {
        ["User.Created"] = "Tạo tài khoản",
        ["User.Updated"] = "Cập nhật tài khoản",
        ["User.RoleChanged"] = "Đổi vai trò tài khoản",
        ["User.StatusChanged"] = "Đổi trạng thái tài khoản",
        ["User.BulkImported"] = "Nhập học viên hàng loạt",
        ["User.ActivationResent"] = "Gửi lại email kích hoạt",
        ["User.GoogleUnlinked"] = "Gỡ liên kết Google",
        ["Account.ProfileUpdated"] = "Cập nhật hồ sơ cá nhân",
        ["Account.AvatarUpdated"] = "Đổi ảnh đại diện",
        ["Account.AvatarRemoved"] = "Gỡ ảnh đại diện",
        ["Account.PasswordChanged"] = "Đổi mật khẩu",
        ["Account.PasswordSet"] = "Đặt mật khẩu",
        ["Account.OtherSessionsEnded"] = "Đăng xuất khỏi các thiết bị khác",
        ["Program.Created"] = "Tạo chương trình",
        ["Program.Updated"] = "Cập nhật chương trình",
        ["Program.Archived"] = "Lưu trữ chương trình",
        ["Program.Restored"] = "Khôi phục chương trình",
        ["Program.Deleted"] = "Xóa chương trình",
        ["Program.DeletedWithContents"] = "Xóa chương trình (kèm nội dung)",
        ["Program.Duplicated"] = "Nhân bản chương trình",
        ["Course.Created"] = "Tạo khóa học",
        ["Course.Updated"] = "Cập nhật khóa học",
        ["Course.Archived"] = "Lưu trữ khóa học",
        ["Course.Restored"] = "Khôi phục khóa học",
        ["Course.Deleted"] = "Xóa khóa học",
        ["Course.DeletedWithContents"] = "Xóa khóa học (kèm nội dung)",
        ["Course.Duplicated"] = "Nhân bản khóa học",
        ["Course.AttendanceLimitChanged"] = "Đổi số buổi vắng tối đa",
        ["Class.Created"] = "Tạo lớp học",
        ["Class.Updated"] = "Cập nhật lớp học",
        ["Class.Archived"] = "Lưu trữ lớp học",
        ["Class.Deleted"] = "Xóa lớp học",
        ["Class.DeletedWithContents"] = "Xóa lớp học (kèm nội dung)",
        ["Class.Duplicated"] = "Nhân bản lớp học",
        ["Class.MentorAssigned"] = "Phân công giảng viên",
        ["Class.MentorRemoved"] = "Hủy phân công giảng viên",
        ["Class.SessionsGenerated"] = "Tạo buổi học theo lịch",
        ["Class.TimetableRebuilt"] = "Tạo lại thời khóa biểu lớp",
        ["ClassAssistant.ConversationDeleted"] = "Xóa cuộc trò chuyện với trợ lý AI",
        ["Enrollment.Transferred"] = "Chuyển lớp cho học viên",
        ["Enrollment.Dropped"] = "Rút học viên khỏi lớp",
        ["StudentImport.Reviewed"] = "Duyệt danh sách học viên",
        ["StudentImport.EnrolledToClass"] = "Xếp học viên vào lớp",
        ["StudentImport.Submitted"] = "Gửi danh sách học viên",
        ["StudentImport.Approved"] = "Duyệt danh sách học viên (toàn bộ)",
        ["StudentImport.Rejected"] = "Từ chối danh sách học viên",
        ["StudentImport.Cancelled"] = "Hủy danh sách học viên",
        ["Attendance.SheetSaved"] = "Lưu bảng điểm danh",
        ["Attendance.Recorded"] = "Cập nhật điểm danh học viên",
        ["Attendance.LegacyReviewRequired"] = "Điểm danh cũ cần rà soát",
        ["HopeSchoolReport.SharingChanged"] = "Đổi chia sẻ báo cáo với Hope School",
        ["Assignment.Created"] = "Tạo bài tập",
        ["Assignment.StatusChanged"] = "Đổi trạng thái bài tập",
        ["Assignment.DeadlineChanged"] = "Đổi hạn nộp bài tập",
        ["Assignment.Deleted"] = "Xóa bài tập",
        ["Assessment.Deleted"] = "Xóa bài kiểm tra",
        ["Grade.Graded"] = "Chấm điểm bài nộp",
        ["Grade.Returned"] = "Trả bài cho học viên",
        ["SubmissionAiFeedback.Approved"] = "Duyệt nhận xét AI",
        ["SubmissionAiFeedback.ReEvaluationRequested"] = "Yêu cầu AI đánh giá lại bài nộp",
        ["Material.Deleted"] = "Xóa tài liệu",
        ["Catalog.DetailLabelChanged"] = "Đổi nhãn câu hỏi",
        ["Catalog.StudentReportsResolved"] = "Đóng báo lỗi của học sinh",
        ["LearningEvidence.PlacementBackfilled"] = "Bổ sung kết quả kiểm tra đầu vào",
        ["LearningState.Rebuilt"] = "Tính lại trạng thái học tập",
        ["Session.Created"] = "Tạo buổi học",
        ["Session.Rescheduled"] = "Đổi lịch buổi học",
        ["Session.Cancelled"] = "Hủy buổi học",
        ["Session.Completed"] = "Đánh dấu buổi học đã hoàn thành",
        ["Audit.Exported"] = "Xuất báo cáo nhật ký",
        ["Audit.Archived"] = "Lưu trữ nhật ký theo tháng",
        ["Audit.ArchiveDownloaded"] = "Tải bản lưu trữ nhật ký",
        ["Maintenance.ScheduleSaved"] = "Lên lịch bảo trì",
        ["Maintenance.ScheduleCancelled"] = "Hủy lịch bảo trì",
        ["Auth.LoginFailed"] = "Đăng nhập thất bại",
        ["Auth.LoginSucceeded"] = "Đăng nhập thành công",
        ["Auth.RefreshTokenReuse"] = "Phát hiện dùng lại token phiên đăng nhập",
        ["Auth.AccountLocked"] = "Khóa tài khoản do đăng nhập sai nhiều lần",
        ["Auth.PasswordReset"] = "Đặt lại mật khẩu",
        ["Account.Activated"] = "Kích hoạt tài khoản",
    };

    private static readonly Dictionary<string, string> EntityLabels = new()
    {
        ["User"] = "Tài khoản",
        ["UserBatch"] = "Tệp nhập",
        ["ImportBatch"] = "Danh sách nhập",
        ["Program"] = "Chương trình",
        ["Class"] = "Lớp học",
        ["Course"] = "Khóa học",
        ["Attendance"] = "Điểm danh",
        ["Session"] = "Buổi học",
        ["AuditExport"] = "Báo cáo",
        ["AuditArchive"] = "Kho lưu trữ nhật ký",
        ["Material"] = "Tài liệu",
        ["Submission"] = "Bài nộp",
        ["Question"] = "Câu hỏi",
        ["AssessmentAttempt"] = "Lượt làm bài kiểm tra",
        ["Assessment"] = "Bài kiểm tra",
        ["BulkImportRequest"] = "Yêu cầu nhập học viên",
        ["Student"] = "Học viên",
        ["AssistantConversation"] = "Cuộc trò chuyện với trợ lý AI",
    };

    /// <summary>Returns the Vietnamese label, or the raw action code when none is registered.</summary>
    public static string Resolve(string action) =>
        Labels.TryGetValue(action, out var label) ? label : action;

    /// <summary>Returns the Vietnamese entity label, or the raw entity type when none is registered.</summary>
    public static string ResolveEntity(string entityType) =>
        EntityLabels.TryGetValue(entityType, out var label) ? label : entityType;

    public static bool Contains(string action) => Labels.ContainsKey(action);
}
