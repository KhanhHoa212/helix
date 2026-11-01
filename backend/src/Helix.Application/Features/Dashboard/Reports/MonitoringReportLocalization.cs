namespace Helix.Application.Features.Dashboard.Reports;

internal static class MonitoringReportLocalization
{
    static readonly Dictionary<string, string> Vietnamese = new()
    {
        ["Started"] = "Đã bắt đầu triển khai", ["NotStarted"] = "Chưa bắt đầu triển khai", ["PastEnd"] = "Đã qua ngày kết thúc",
        ["NeedsReview"] = "Cần xác minh", ["NoRecord"] = "Chưa có bản ghi", ["Staff"] = "Có người ghi cụ thể", ["Unattributed"] = "Không ghi tên người ghi", ["Legacy"] = "Thiếu thời gian ghi nhận",
        ["Yes"] = "Có",
        ["No"] = "Không",
        ["Upcoming classes"] = "Lớp chưa bắt đầu triển khai", ["Past planned end classes"] = "Lớp qua ngày kết thúc", ["Status review classes"] = "Lớp cần rà soát trạng thái", ["ProgramMissing"] = "Chương trình chưa có ngày học", ["ClassMissing"] = "Lớp chưa có ngày học", ["OutsideProgram"] = "Ngày học chưa hợp lệ trong chương trình",
        ["Teaching setup complete"] = "Lớp đủ cấu hình giảng dạy",
        ["In progress missing setup"] = "Lớp đang học thiếu cấu hình",
        ["Upcoming missing setup"] = "Lớp sắp học thiếu cấu hình",
        ["In progress seats"] = "Lượt ghi danh ở lớp đang học",
        ["Upcoming seats"] = "Lượt ghi danh ở lớp sắp học",
        ["Stored upcoming sessions"] = "Buổi học có trạng thái sắp diễn ra",
        ["Stored completed sessions"] = "Buổi học đã đánh dấu hoàn thành",
        ["Stored cancelled sessions"] = "Buổi học đã hủy",
        ["NoOpportunities"] = "Chưa có dữ liệu đủ điều kiện",
        ["Available"] = "Có dữ liệu",
        ["Partial"] = "Chưa ghi đủ dữ liệu",
        ["Unrecorded"] = "Chưa ghi điểm danh",
        ["Upcoming"] = "Sắp học",
        ["InProgress"] = "Đang học",
        ["Completed"] = "Đã kết thúc",
        ["Archived"] = "Đã lưu trữ",
        ["Present"] = "Có mặt",
        ["Late"] = "Đi muộn",
        ["Absent"] = "Vắng",
        ["Excused"] = "Vắng có phép",
        ["Missing"] = "Chưa nộp",
        ["AwaitingGrade"] = "Chờ chấm",
        ["Unreleased"] = "Chưa trả điểm",
        ["Returned"] = "Đã trả điểm",
        ["Operational classes"] = "Lớp khớp bộ lọc",
        ["In progress"] = "Lớp đã bắt đầu triển khai",
        ["Preparation classes (separate scope)"] = "Lớp thuộc chương trình nháp (phạm vi riêng)",
        ["Enrollment seats"] = "Lượt ghi danh",
        ["Unique students"] = "Học viên duy nhất",
        ["Capacity"] = "Sức chứa",
        ["Mentor assigned"] = "Lớp đã phân công giảng viên",
        ["With dated sessions"] = "Lớp đã có buổi học",
        ["Missing period"] = "Lớp chưa có thời gian học",
        ["Without sessions"] = "Lớp chưa có buổi học"
    };
    static readonly Dictionary<string, string> English = new()
    {
        ["Started"] = "Delivery has started", ["NotStarted"] = "Delivery not started", ["PastEnd"] = "Past planned end", ["NeedsReview"] = "Needs verification", ["Staff"] = "Confirmed manual decision", ["Unattributed"] = "No named recorder", ["Legacy"] = "Missing recording time", ["NoRecord"] = "No stored decision",
        ["Operational classes"] = "Matching classes", ["In progress"] = "Delivery started", ["Upcoming classes"] = "Delivery not started", ["ProgramMissing"] = "Program dates missing", ["ClassMissing"] = "Class dates missing", ["OutsideProgram"] = "Dates not valid within program",
        ["NoOpportunities"] = "No eligible opportunities",
        ["Available"] = "Available",
        ["Partial"] = "Partially recorded",
        ["Unrecorded"] = "Attendance unrecorded",
        ["InProgress"] = "In progress",
        ["AwaitingGrade"] = "Awaiting grading",
        ["Unreleased"] = "Not returned"
    };
    public static void Apply(MonitoringReportData data)
    {
        // IDs are identifiers, not quantities: preserve PostgreSQL bigint precision in JSON/Excel.
        foreach (var table in data.Tables)
            for (var c = 0; c < table.Columns.Count; c++)
                if (table.Columns[c].Key.EndsWith("Id", StringComparison.Ordinal))
                    foreach (var row in table.Rows)
                        if (row[c] != null) row[c] = Convert.ToString(row[c], System.Globalization.CultureInfo.InvariantCulture);
        var labels = data.Language == "vi" ? Vietnamese : English;
        if (data.Language != "vi")
        {
            var filters = new Dictionary<string, string>
            {
                ["All"] = "All results", ["MissingSetup"] = "Setup needs review",
                ["MissingMentor"] = "Class mentor needs review", ["MissingPeriod"] = "Delivery dates need review",
                ["NoSessions"] = "No sessions", ["Full"] = "At capacity", ["StatusReview"] = "Stored status needs review",
                ["PastEnd"] = "Past planned end", ["InProgress"] = "Delivery has started", ["Upcoming"] = "Delivery has not started",
                ["InProgressMissingSetup"] = "Started delivery with setup gaps", ["UpcomingMissingSetup"] = "Setup gaps before delivery",
                ["Absent"] = "Saved absences", ["Unrecorded"] = "Missing attendance records", ["MissingWork"] = "Missing due work",
                ["NoEvidence"] = "No eligible evidence", ["name"] = "Name", ["priority"] = "Needs attention first",
                ["absence"] = "Most absences", ["missing"] = "Most missing work", ["unrecorded"] = "Most missing attendance records"
            };
            var context = data.Tables.FirstOrDefault(t => t.Key == "context");
            if (context != null) foreach (var row in context.Rows)
                if (row[0] is "Result filter" or "Sort" && row[1] is string code && filters.TryGetValue(code, out var label))
                    row[1] = label;
        }
        if (data.Language == "vi")
        {
            var context = data.Tables.FirstOrDefault(t => t.Key == "context");
            var contextLabels = new Dictionary<string, string>
            {
                ["Report ID"] = "Mã báo cáo",
                ["Audience"] = "Phạm vi quyền xem",
                ["View"] = "Nội dung báo cáo",
                ["Scope"] = "Phạm vi đã chọn", ["Result filter"] = "Bộ lọc kết quả", ["Search"] = "Từ khóa", ["Sort"] = "Sắp xếp",
                ["All"] = "Tất cả", ["MissingSetup"] = "Cần rà soát thiết lập", ["MissingMentor"] = "Giảng viên cần kiểm tra", ["MissingPeriod"] = "Ngày học cần kiểm tra", ["NoSessions"] = "Chưa có buổi học", ["Full"] = "Đầy chỗ", ["StatusReview"] = "Trạng thái cần rà soát", ["PastEnd"] = "Qua ngày kết thúc", ["InProgress"] = "Đã đến lịch học", ["Upcoming"] = "Chưa bắt đầu triển khai", ["InProgressMissingSetup"] = "Đã triển khai, thiếu thiết lập", ["UpcomingMissingSetup"] = "Chưa triển khai, thiếu thiết lập", ["Absent"] = "Có vắng đã lưu", ["Unrecorded"] = "Chưa có bản ghi điểm danh", ["MissingWork"] = "Bài đến hạn chưa nộp", ["NoEvidence"] = "Chưa có minh chứng đủ điều kiện", ["name"] = "Tên", ["priority"] = "Ưu tiên cần xử lý", ["absence"] = "Nhiều lượt vắng", ["missing"] = "Nhiều bài chưa nộp", ["unrecorded"] = "Nhiều lượt chưa ghi",
                ["Evaluated at (UTC)"] = "Thời điểm đọc dữ liệu (UTC)",
                ["Time zone"] = "Múi giờ",
                ["Rules"] = "Phiên bản cách tính",
                ["Attendance"] = "Cách tính tham dự", ["Attribution"] = "Thông tin nguồn điểm danh", ["Saved attendance decisions count as stored, including records without a named recorder or recording time. Attribution gaps are reported separately."] = "Tính theo trạng thái điểm danh đã lưu, gồm bản ghi thiếu tên người ghi hoặc thời gian ghi nhận. Phần thiếu thông tin nguồn được thống kê riêng.",
                ["Submission"] = "Cách tính nộp bài",
                ["History"] = "Giới hạn dữ liệu lịch sử",
                ["Queue"] = "Phạm vi hàng đợi",
                ["Empty tables"] = "Bảng không có dữ liệu",
                ["Expires at"] = "Thời điểm hết hạn",
                ["(Present + Late) / recorded (including Excused). Unrecorded is not absent."] = "(Có mặt + Đi muộn) / tổng lượt đã ghi, bao gồm vắng có phép. Chưa ghi không được tính là vắng.",
                ["Latest valid submission / eligible due opportunities. Null denominator is no data."] = "Lần nộp hợp lệ mới nhất / tổng lượt bài đến hạn đủ điều kiện. Không có mẫu số nghĩa là chưa có dữ liệu.",
                ["Retained enrollment intervals; current publication/deadline states. This is a new export capture, not a historical ledger."] = "Dựa trên khoảng ghi danh còn được lưu và trạng thái công bố, hạn nộp hiện tại. Đây là dữ liệu cố định cho lần xuất này, chưa phải sổ lịch sử.",
                ["Current, all time, independent of learning period."] = "Hiện cần xử lý, tính mọi thời gian; không áp dụng kỳ học tập hoặc bộ lọc vấn đề.",
                ["No eligible rows; not a measured zero rate."] = "Chưa có bản ghi đủ điều kiện, không phải tỷ lệ đã đo bằng 0.",
                ["Coordinator"] = "Điều phối viên",
                ["HopeSchool"] = "Đại diện Hope School",
                ["operations"] = "Vận hành lớp",
                ["learning"] = "Giảng dạy và học tập",
                ["students"] = "Học viên"
            };
            if(context!=null) foreach(var row in context.Rows)
            {
                var key=row[0]?.ToString();
                if(row[0] is string heading && contextLabels.TryGetValue(heading,out var translated))row[0]=translated;
                if(key!="Search" && key!="Scope" && row.Length>1 && row[1] is string value && contextLabels.TryGetValue(value,out var label))row[1]=label;
            }
        }
        foreach (var table in data.Tables) for (var c = 0; c < table.Columns.Count; c++) if (table.Columns[c].Type == "system")
            foreach (var row in table.Rows) if (row[c] is string text && labels.TryGetValue(text, out var label)) row[c] = label;
    }
}
