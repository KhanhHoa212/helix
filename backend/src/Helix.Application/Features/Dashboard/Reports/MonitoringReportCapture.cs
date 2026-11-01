using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Dashboard.DTOs;
using Helix.Application.Features.Dashboard.Queries.GetCoordinatorOperations;
using Helix.Application.Features.Dashboard.Queries.GetCoordinatorLearning;
using Helix.Application.Features.Dashboard.Queries.GetCoordinatorStudentEvidence;
using Helix.Application.Features.Dashboard.Queries.GetMonitoringEvidence;
namespace Helix.Application.Features.Dashboard.Reports;
// Capture the same read models as the screen inside one repeatable-read transaction.
internal sealed class MonitoringReportCapture(IApplicationDbContext db, ICurrentUserService user, IDateTimeService clock)
{
    const int MaxRows = MonitoringReportPolicy.MaxRows;
    const int MaxEvidence = MonitoringReportPolicy.MaxEvidence;
    sealed class FixedClock(DateTime now) : IDateTimeService { public DateTime UtcNow => now; }
    static ReportColumn C(string k, string en, string vi, string type = "text") => new(k, en, vi, k.EndsWith("Id", StringComparison.Ordinal) ? "text" : type);
    static readonly List<ReportColumn> Identity = [C("classId", "Class ID", "Mã lớp", "number"), C("class", "Class", "Lớp"), C("course", "Course", "Khóa học"), C("program", "Program", "Chương trình")];
    static readonly List<ReportColumn> Counts = [C("needsReview", "Attendance needs verification", "Điểm danh cần xác minh", "number"), C("unattributed", "No named recorder", "Chưa rõ người ghi", "number"), C("legacyCount", "Legacy recording metadata", "Thiếu thời gian ghi nhận", "number"), C("present", "Present", "Có mặt", "number"), C("late", "Late", "Đi muộn", "number"), C("absent", "Absent", "Vắng", "number"), C("excused", "Excused", "Vắng có phép", "number"), C("unrecorded", "Unrecorded", "Chưa ghi điểm danh", "number"), C("missing", "Missing work", "Chưa nộp", "number"), C("awaiting", "Awaiting grading", "Chờ chấm", "number"), C("unreleased", "Not returned", "Chưa trả điểm", "number"), C("returned", "Returned", "Đã trả điểm", "number"), C("attendanceState", "Attendance data", "Dữ liệu điểm danh", "system"), C("workState", "Assignment data", "Dữ liệu bài tập", "system"), C("attendanceRate", "Attendance (%)", "Tham dự (%)", "number"), C("coverageRate", "Attendance recorded (%)", "Đã ghi điểm danh (%)", "number"), C("submittedRate", "Submitted (%)", "Đã nộp (%)", "number")];
    static object?[] Values(AttendanceCountsDto a, AssignmentCountsDto w) => [a.NeedsReviewRecords, a.UnattributedRecords, a.LegacyRecords, a.Present, a.Late, a.Absent, a.Excused, a.Unrecorded, w.Missing, w.AwaitingGrade, w.Unreleased, w.Returned, a.DataState, w.DataState, Rate(a.Present + a.Late, a.Present + a.Late + a.Absent + a.Excused), Rate(a.Present + a.Late + a.Absent + a.Excused, a.Present + a.Late + a.Absent + a.Excused + a.Unrecorded), Rate(w.AwaitingGrade + w.Unreleased + w.Returned, w.Missing + w.AwaitingGrade + w.Unreleased + w.Returned)];
    static decimal? Rate(int numerator, int denominator) => denominator == 0 ? null : Math.Round(100m * numerator / denominator, 2);
    static void Limit(int count, int max = MaxRows) { if (count > max) throw new ValidationException("Report", $"This report exceeds {max} rows. Narrow the filters or period.", "MONITORING_REPORT_LIMIT"); }
    // Normalize once for both dataset capture and the persisted/exported scope.
    internal static MonitoringScope NormalizeScope(MonitoringScope scope, string view)
    {
        if (scope.Overview) scope = scope with { Search = null, Sort = null };
        return scope with { Sort = scope.Sort ?? (view == "learning" ? "name" : view == "students" ? "absence" : "priority"), PageNumber = 1 };
    }
    public async Task<MonitoringReportData> Capture(Guid id, MonitoringScope scope, string view, string language, bool evidence, DateTimeOffset expires, CancellationToken ct)
    {
        scope = NormalizeScope(scope, view);
        var now = clock.UtcNow;
        var frozen = new FixedClock(now);
        var tables = new List<ReportTable>();
        MonitoringContextDto? context = null;
        var classes = new HashSet<long>(); var pairs = new HashSet<(long Class, long Student)>();
        if (view == "operations")
        {
            var h = new GetCoordinatorOperationsQueryHandler(db, user, frozen);
            var all = new List<ClassOperationDto>(); CoordinatorOperationsDto? first = null;
            for (int page = 1; ; page++)
            {
                var data = await h.Handle(new GetCoordinatorOperationsQuery(scope) { PageNumber = page, PageSize = 100 }, ct);
                first ??= data; Limit(data.Classes.TotalCount); all.AddRange(data.Classes.Items);
                if (all.Count >= data.Classes.TotalCount) break;
            }
            context = first!.Context!;
            tables.Add(new("summary", "Summary", "Tổng hợp", [C("metric", "Metric", "Chỉ số", "system"), C("value", "Count", "Số lượng", "number")], [
                ["Operational classes", first.OperationalClasses], ["In progress", first.InProgressClasses], ["Upcoming classes", first.UpcomingClasses], ["Past planned end classes", first.PastEndClasses], ["Status review classes", first.StatusReviewClasses],
                ["Teaching setup complete", first.TeachingSetupCompleteCount], ["In progress missing setup", first.InProgressMissingSetup], ["Upcoming missing setup", first.UpcomingMissingSetup],
                ["Enrollment seats", first.EnrollmentSeats], ["In progress seats", first.InProgressSeats], ["Upcoming seats", first.UpcomingSeats],
                ["Unique students", first.UniqueStudents], ["Capacity", first.Capacity], ["Mentor assigned", first.MentorAssigned],
                ["With dated sessions", first.ScheduleConfigured], ["Missing period", first.MissingPeriod], ["Without sessions", first.WithoutSessions],
                ["Stored upcoming sessions", first.UpcomingSessions], ["Stored completed sessions", first.CompletedSessions], ["Stored cancelled sessions", first.CancelledSessions]]));
            tables.Add(new("operations", "Class operations", "Vận hành lớp", [.. Identity, C("progress", "Delivery progress", "Tiến độ theo lịch", "system"), C("statusReview", "Status review needed", "Cần kiểm tra trạng thái", "system"), C("status", "Stored status", "Trạng thái lưu", "system"), C("setupComplete", "Teaching setup complete", "Đủ cấu hình giảng dạy", "system"), C("mentor", "Class mentor", "Giảng viên phụ trách"), C("enrolled", "Enrollment seats", "Lượt ghi danh", "number"), C("capacity", "Capacity", "Sức chứa", "number"), C("missingMentor", "Mentor needs review", "Giảng viên cần kiểm tra", "system"), C("missingPeriod", "Delivery dates need review", "Ngày học cần kiểm tra", "system"), C("periodIssue", "Date issue", "Vấn đề ngày học", "system"), C("missingSessions", "Missing sessions", "Chưa có buổi học", "system"), C("sessions", "Non-cancelled sessions", "Buổi học chưa hủy", "number"), C("startDate", "Start date", "Ngày bắt đầu", "date"), C("endDate", "End date", "Ngày kết thúc", "date")],
                all.Select(r => new object?[] { r.ClassId, r.Name, r.CourseName, r.ProgramName, r.DeliveryState, r.StatusNeedsReview ? "Yes" : "No", r.Status.ToString(), r.IsTeachingSetupComplete ? "Yes" : "No", r.MentorName, r.EnrollmentSeats, r.Capacity, r.MissingMentor ? "Yes" : "No", r.MissingPeriod ? "Yes" : "No", r.PeriodIssue, r.MissingSessions ? "Yes" : "No", r.NonCancelledSessions, r.StartDate, r.EndDate }).ToList()));
        }
        else if (view == "learning")
        {
            var h = new GetCoordinatorLearningQueryHandler(db, user, frozen);
            var all = new List<ClassLearningDto>(); CoordinatorLearningDto? first = null;
            for (int page = 1; ; page++)
            {
                var data = await h.Handle(new GetCoordinatorLearningQuery(scope) { PageNumber = page, PageSize = 100, IncludeSummary = page == 1, IncludeDashboard = false }, ct);
                first ??= data; Limit(data.Classes.TotalCount); all.AddRange(data.Classes.Items);
                if (all.Count >= data.Classes.TotalCount) break;
            }
            context = first!.Context!;
            var authorizedScope = scope with { AudienceStudents = await MonitoringQueries.AuthorizeAsync(db, user, scope, ct) };
            var dashboard = await MonitoringDashboardQueries.Read(db, authorizedScope, MonitoringPeriod.Resolve(scope, now), all.Select(r => r.ClassId).ToArray(), ct, MaxRows + 1);
            Limit(dashboard.AttentionRows);
            tables.Add(new("dashboard", "Learning overview", "Tổng quan học tập", [C("students", "Distinct students", "Học sinh không trùng", "number"), C("withEvidence", "With evidence", "Có dữ liệu học tập", "number"), C("mean", "Published mean (%)", "Điểm TB đã công bố (%)", "number"), C("samples", "Published results", "Kết quả đã công bố", "number"), C("attention", "Students to review", "Học sinh cần xem xét", "number")], [[dashboard.UniqueStudents, dashboard.StudentsWithEvidence, dashboard.MeanPercent, dashboard.GradeSamples, dashboard.AttentionStudents]]));
            tables.Add(new("attention", "Students to review", "Học sinh cần xem xét", [C("studentId", "Student ID", "Mã học sinh"), C("student", "Student", "Học sinh"), C("classId", "Class ID", "Mã lớp"), C("class", "Class", "Lớp"), C("missing", "Missing work in period", "Bài chưa nộp trong kỳ", "number"), C("low", "Published results below 5/10 in period", "Bài đã công bố dưới 5/10 trong kỳ", "number"), C("absent", "Confirmed absences through period end", "Vắng đã xác nhận đến cuối kỳ", "number"), C("limit", "Course absence limit", "Giới hạn vắng của khóa học", "number")], dashboard.Attention.Select(r => new object?[] { r.StudentId, r.Name, r.ClassId, r.ClassName, r.MissingAssignments, r.LowResults, r.Absences, r.AbsenceLimit }).ToList()));
            var gradeInsight = await new Helix.Application.Features.Dashboard.Queries.GetMonitoringInsight.GetMonitoringInsightQueryHandler(db, user, frozen).Handle(new Helix.Application.Features.Dashboard.Queries.GetMonitoringInsight.GetMonitoringInsightQuery(authorizedScope) { Kind = "grades" }, ct);
            tables.Add(new("skillGrades", "Published grades by skill", "Điểm đã công bố theo kỹ năng", [C("skill", "Skill", "Kỹ năng"), C("mean", "Mean (%)", "Trung bình (%)", "number"), C("samples", "Published results", "Kết quả đã công bố", "number")], gradeInsight.Skills.Select(x => new object?[] { x.Skill, x.MeanPercent, x.Samples }).ToList()));
            tables.Add(new("grades", "Published grades by class", "Điểm đã công bố theo lớp", [C("classId", "Class ID", "Mã lớp"), C("mean", "Mean (%)", "Trung bình (%)", "number"), C("samples", "Results", "Số kết quả", "number")], dashboard.ClassGrades.Select(r => new object?[]{r.ClassId,r.MeanPercent,r.Samples}).ToList()));
            var deliveryHandler = new Helix.Application.Features.Dashboard.Queries.GetMonitoringInsight.GetMonitoringInsightQueryHandler(db, user, frozen);
            var mentorRows = new List<object?[]>(); var sessionRows = new List<object?[]>();
            for (int page = 1; ; page++)
            {
                var delivery = await deliveryHandler.Handle(new Helix.Application.Features.Dashboard.Queries.GetMonitoringInsight.GetMonitoringInsightQuery(authorizedScope) { Kind = "teaching", PageNumber = page, PageSize = 100 }, ct);
                Limit(delivery.Mentors!.TotalCount); Limit(delivery.Sessions!.TotalCount);
                mentorRows.AddRange(delivery.Mentors.Items.Select(m => new object?[] { m.MentorId, m.Name, m.Sessions, m.Completed, m.ScheduledMinutes / 60m }));
                sessionRows.AddRange(delivery.Sessions.Items.Select(x => new object?[] { x.SessionId, x.ClassId, x.ClassName, x.MentorName, x.Date, x.StartTime.ToString("HH:mm"), x.EndTime.ToString("HH:mm") }));
                if (page * 100 >= Math.Max(delivery.Mentors.TotalCount, delivery.Sessions.TotalCount)) break;
            }
            tables.Add(new("sessionMentors", "Delivery by session mentor", "Giảng dạy theo GV buổi học", [C("mentorId", "Session mentor ID", "Mã GV buổi học", "number"), C("mentor", "Session mentor", "Giảng viên buổi học"), C("sessions", "Elapsed sessions", "Buổi đã qua giờ", "number"), C("completed", "Confirmed complete", "Đã xác nhận hoàn thành", "number"), C("hours", "Scheduled hours (not actual teaching)", "Giờ theo lịch (không phải thực dạy)", "number")], mentorRows));
            tables.Add(new("unconfirmedSessions", "Sessions to confirm", "Buổi cần xác nhận", [C("sessionId", "Session ID", "Mã buổi học", "number"), C("classId", "Class ID", "Mã lớp", "number"), C("class", "Class", "Lớp"), C("mentor", "Session mentor", "Giảng viên buổi học"), C("date", "Date (Vietnam)", "Ngày (giờ Việt Nam)", "date"), C("start", "Start (Vietnam)", "Bắt đầu (giờ Việt Nam)"), C("end", "End (Vietnam)", "Kết thúc (giờ Việt Nam)")], sessionRows));
            tables.Add(new("summary", "Summary", "Tổng hợp", Counts, [Values(first.Attendance, first.Assignments)]));
            tables.Add(new("learning", "Learning by class", "Học tập theo lớp", [.. Identity, C("currentMentor", "Current class mentor", "Giảng viên phụ trách hiện tại"), C("seats", "Enrolled", "Sĩ số", "number"), C("capacity", "Capacity", "Sức chứa", "number"), C("attention", "Students to review", "Học sinh cần xem xét", "number"), .. Counts], all.Select(r => new object?[] { r.ClassId, r.Name, r.CourseName, r.ProgramName, r.CurrentMentorName, r.EnrollmentSeats, r.Capacity, r.AttentionStudents }.Concat(Values(r.Attendance, r.Assignments)).ToArray()).ToList()));
            tables.Add(new("weekly", "Weekly evidence", "Minh chứng theo tuần", [C("week", "Week starting (Vietnam)", "Tuần bắt đầu (giờ Việt Nam)", "date"), .. Counts], first.Trend.Select(r => new object?[] { r.WeekStart }.Concat(Values(r.Attendance, r.Assignments)).ToArray()).ToList()));
            if (first.QueueAvailable) tables.Add(new("current_queue", "Current queue - all time", "Chờ xử lý - mọi thời gian", [C("awaiting", "Awaiting grading", "Chờ chấm", "number"), C("unreleased", "Not returned", "Chưa trả điểm", "number")], [[first.AwaitingGrade, first.Unreleased]]));
            foreach (var r in all) classes.Add(r.ClassId);
            if(first.QueueAvailable)
            {
                var handler=new Helix.Application.Features.Dashboard.Queries.GetMonitoringGradingQueue.GetMonitoringGradingQueueHandler(db,user,frozen);
                var queueRows=new List<object?[]>();
                for(var page=1;;page++)
                {
                    var queuePage=await handler.Handle(new Helix.Application.Features.Dashboard.Queries.GetMonitoringGradingQueue.GetMonitoringGradingQueueQuery(scope){Problem=null,Search=null,Sort=null,PageNumber=page,PageSize=100},ct);
                    Limit(queuePage.Rows.TotalCount);
                    queueRows.AddRange(queuePage.Rows.Items.Select(r=>new object?[]{r.SubmissionId,r.AssignmentId,r.AssignmentName,r.ClassId,r.ClassName,r.StudentId,r.StudentName,r.MentorName,r.Deadline,r.SubmittedAt,r.State}));
                    if(queueRows.Count>=queuePage.Rows.TotalCount)break;
                }
                tables.Add(new("queueDetails","Current queue · all time","Hàng đợi hiện tại · mọi thời gian",[C("submissionId","Submission ID","Mã bài nộp"),C("assignmentId","Assignment ID","Mã bài tập"),C("assignment","Assignment","Bài tập"),C("classId","Class ID","Mã lớp"),C("class","Class","Lớp"),C("studentId","Student ID","Mã học viên"),C("student","Student","Học viên"),C("mentor","Current class mentor","Giảng viên phụ trách"),C("deadline","Deadline (Vietnam)","Hạn nộp (giờ Việt Nam)","datetime"),C("submittedAt","Submitted at (Vietnam)","Nộp lúc (giờ Việt Nam)","datetime"),C("state","State","Trạng thái","system")],queueRows));
            }

        }
        else
        {
            var h = new GetCoordinatorStudentEvidenceQueryHandler(db, user, frozen);
            var all = new List<StudentLearningEvidenceDto>(); CoordinatorStudentEvidenceDto? first = null;
            for (int page = 1; ; page++)
            {
                var data = await h.Handle(new GetCoordinatorStudentEvidenceQuery(scope) { IncludeFacetCounts = false, PageNumber = page, PageSize = 100 }, ct);
                first ??= data; Limit(data.Students.TotalCount); all.AddRange(data.Students.Items);
                if (all.Count >= data.Students.TotalCount) break;
            }
            context = first!.Context!; var s = first.Summary!;
            tables.Add(new("summary", "Summary", "Tổng hợp", [C("unique", "Unique students", "Học viên duy nhất", "number"), C("rows", "Student-class pairs", "Cặp học viên - lớp", "number"), C("absences", "Recorded absences", "Lượt vắng đã ghi", "number"), C("missing", "Missing work", "Lượt chưa nộp", "number"), C("unrecorded", "Unrecorded attendance", "Lượt chưa ghi điểm danh", "number"), C("withoutEvidence", "Students with no evidence", "Học viên chưa có minh chứng", "number")], [[s.UniqueStudents, s.StudentClassRows, s.RecordedAbsences, s.MissingAssignments, s.UnrecordedAttendance, s.StudentsWithoutEvidence]]));
            tables.Add(new("students", "Students by class", "Học viên theo lớp", [C("studentId", "Student ID", "Mã học viên", "number"), C("student", "Student", "Học viên"), .. Identity, .. Counts, C("lowResults", "Published results below 5/10 in period", "Bài đã công bố dưới 5/10 trong kỳ", "number")], all.Select(r => new object?[] { r.StudentId, r.Name, r.ClassId, r.ClassName, r.CourseName, r.ProgramName }.Concat(Values(r.Attendance, r.Assignments)).Append((object?)r.LowResults).ToArray()).ToList()));
            foreach (var r in all) { classes.Add(r.ClassId); pairs.Add((r.ClassId, r.StudentId)); }
        }
        if (evidence && view != "operations")
        {
            var ah = new GetMonitoringEvidenceQueryHandler(db, user, frozen);
            var aRows = new List<object?[]>(); var wRows = new List<object?[]>();
            foreach (var classId in classes.Order()) foreach (var kind in new[] { "attendance", "assignments" })
            {
                for (int page = 1; ; page++)
                {
                    var data = await ah.Handle(new GetMonitoringEvidenceQuery(scope) { ClassId = classId, Problem = null, EvidenceStudentIds = view == "students" ? pairs.Where(p => p.Class == classId).Select(p => p.Student).ToArray() : null, Kind = kind, PageNumber = page, PageSize = 100 }, ct);
                    var total = data.AttendanceRows?.TotalCount ?? data.AssignmentRows!.TotalCount;
                    Limit(total, MaxEvidence);
                    if (data.AttendanceRows != null) foreach (var r in data.AttendanceRows.Items) if (view != "students" || pairs.Contains((classId, r.StudentId)))
                        aRows.Add([classId, r.StudentId, r.StudentName, r.SessionId, r.Title, r.Date, r.StartTime.ToString("HH:mm"), r.EndTime.ToString("HH:mm"), r.Status ?? "Unrecorded", r.LegacyRecord ? "Yes" : "No", r.RecordingSource, r.RecordedAt]);
                    if (data.AssignmentRows != null) foreach (var r in data.AssignmentRows.Items) if (view != "students" || pairs.Contains((classId, r.StudentId)))
                        wRows.Add([classId, r.StudentId, r.StudentName, r.AssignmentId, r.Title, r.Deadline, r.SubmissionId, r.SubmittedAt, r.Status, r.ReturnedScorePercent, r.ReturnedFeedback]);
                    Limit(aRows.Count + wRows.Count, MaxEvidence);
                    if (page * 100 >= total) break;
                }
            }
            tables.Add(new("attendance", "Attendance evidence", "Minh chứng điểm danh", [C("classId", "Class ID", "Mã lớp", "number"), C("studentId", "Student ID", "Mã học viên", "number"), C("student", "Student", "Học viên"), C("sessionId", "Session ID", "Mã buổi học", "number"), C("title", "Session", "Buổi học"), C("date", "Date", "Ngày", "date"), C("start", "Start (Vietnam)", "Bắt đầu (giờ Việt Nam)"), C("end", "End (Vietnam)", "Kết thúc (giờ Việt Nam)"), C("status", "Attendance", "Điểm danh", "system"), C("legacy", "Missing recording time", "Thiếu thời gian ghi nhận", "system"), C("source", "Recording attribution", "Thông tin người ghi", "system"), C("recordedAt", "Recorded at (Vietnam)", "Ghi nhận lúc (giờ Việt Nam)", "datetime")], aRows));
            tables.Add(new("assignments", "Assignment evidence", "Minh chứng bài tập", [C("classId", "Class ID", "Mã lớp", "number"), C("studentId", "Student ID", "Mã học viên", "number"), C("student", "Student", "Học viên"), C("assignmentId", "Assignment ID", "Mã bài tập", "number"), C("title", "Assignment", "Bài tập"), C("deadline", "Deadline (Vietnam)", "Hạn nộp (giờ Việt Nam)", "datetime"), C("submissionId", "Submission ID", "Mã bài nộp", "number"), C("submittedAt", "Submitted at (Vietnam)", "Nộp lúc (giờ Việt Nam)", "datetime"), C("status", "Status", "Trạng thái", "system"), C("scorePercent", "Returned score (%)", "Điểm đã trả (%)", "number"), C("feedback", "Returned feedback", "Nhận xét đã trả")], wRows));
        }
        var audience = scope.HopeAudience ? await MonitoringQueries.AuthorizeAsync(db, user, scope, ct) : null;
        var ids = audience == null ? [] : await Microsoft.EntityFrameworkCore.EntityFrameworkQueryableExtensions.ToArrayAsync(audience, ct);
        return new(id, context! with { Mode = "ReportSnapshot" }, view, language, expires, tables) { AudienceStudentIds = ids };
    }
}
