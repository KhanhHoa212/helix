using System.Globalization;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.ClassAssistant.Common;
using Helix.Application.Features.ClassAssistant.DTOs;
using Helix.Application.Features.ClassAssistant.Drafts;
using Helix.Application.Features.ClassAssistant.Prompts;
using Helix.Application.Features.Classes.Common;
using Helix.Domain.Enums;

namespace Helix.Application.Features.ClassAssistant.Replies;

/// <summary>
/// Writes every assistant reply from fixed templates in the request's language (vi or en). The model never writes
/// user-facing text, so nothing here can contain a made-up fact.
/// </summary>
public static class ClassAssistantReplyComposer
{
    private static bool English(string language) => string.Equals(language, "en", StringComparison.OrdinalIgnoreCase);
    private static string Pick(string language, string vi, string en) => English(language) ? en : vi;
    private static string Date(DateOnly? value) => value?.ToString("dd/MM/yyyy", CultureInfo.InvariantCulture) ?? "?";

    public static AssistantReply Compose(DraftEvaluation evaluation, AssistantIntent intent, string language,
        ClassAssistantDraft? before = null)
    {
        var lines = new List<string>();
        if (intent == AssistantIntent.Confirm && !evaluation.CanConfirm)
            lines.Add(evaluation.Target switch
            {
                DraftTarget.Program => Pick(language, "Bản nháp chưa đủ để tạo chương trình.", "The draft is not ready to create a program yet."),
                DraftTarget.Course => Pick(language, "Bản nháp chưa đủ để tạo khóa học.", "The draft is not ready to create a course yet."),
                _ => Pick(language, "Bản nháp chưa đủ để tạo lớp.", "The draft is not ready to create a class yet.")
            });

        var known = before is null
            ? KnownLines(evaluation, language)
            : DeltaKnownLines(before, evaluation, language);
        if (known.Count > 0 && !evaluation.CanConfirm)
            lines.Add(Pick(language,
                $"Đã ghi nhận: {string.Join(", ", known)}.",
                $"Got it: {string.Join(", ", known)}."));
        else if (before is not null && known.Count == 0 && intent == AssistantIntent.ProvideInfo
            && !evaluation.CanConfirm && before.Target == evaluation.Draft.Target
            && !evaluation.Issues.Any(i => i.Blocking))
            lines.Add(Pick(language,
                "Mình chưa ghi nhận được thông tin mới từ tin nhắn vừa rồi.",
                "I didn't catch any new details from that message."));

        if (evaluation.CanConfirm)
        {
            foreach (var warning in evaluation.Issues.Where(i => !i.Blocking))
                lines.Add(IssueText(warning, language));

            if (evaluation.Target != DraftTarget.Class)
            {
                var confirm = evaluation.Target == DraftTarget.Program
                    ? Pick(language, "Bấm nút Tạo chương trình để xác nhận.", "Press Create program to confirm.")
                    : Pick(language, "Bấm nút Tạo khóa học để xác nhận.", "Press Create course to confirm.");
                lines.Add(Pick(language, $"Bản nháp đã đủ thông tin. {confirm}", $"The draft is complete. {confirm}"));
            }
            else if (evaluation.Draft.BundleToClass)
            {
                var detail = evaluation.Draft.MentorId is null
                    ? Pick(language, "chưa sinh buổi học vì chưa có mentor", "no sessions yet because no mentor is assigned")
                    : Pick(language, $"sẽ sinh {evaluation.SessionsPreviewCount} buổi học",
                        $"will generate {evaluation.SessionsPreviewCount} sessions");
                var scope = evaluation.Draft.CreatingProgram && evaluation.Draft.CreatingCourse
                    ? Pick(language, "Chương trình mới, Khóa học mới và Lớp học", "the new Program, new Course and Class")
                    : Pick(language, "Khóa học mới và Lớp học", "the new Course and Class");
                lines.Add(Pick(language,
                    $"Thông tin {scope} đã đầy đủ ({detail}). Vui lòng kiểm tra toàn bộ trong bảng tổng hợp bên dưới và bấm Xác nhận & Tạo.",
                    $"All details for {scope} are ready ({detail}). Please review the summary table below and press Confirm & Create."));
            }
            else
            {
                var confirm = Pick(language, "Bấm nút Tạo lớp để xác nhận.", "Press Create class to confirm.");
                var detail = evaluation.Draft.MentorId is null
                    ? Pick(language, "chưa sinh buổi học vì chưa có mentor", "no sessions yet because no mentor is assigned")
                    : Pick(language, $"sẽ sinh {evaluation.SessionsPreviewCount} buổi học",
                        $"will generate {evaluation.SessionsPreviewCount} sessions");
                lines.Add(Pick(language,
                    $"Bản nháp lớp đã đủ thông tin ({detail}). {confirm}",
                    $"The class draft is ready ({detail}). {confirm}"));
            }
        }
        else
        {
            var nextPrompt = BuildNextPrompt(evaluation, language);
            if (!string.IsNullOrWhiteSpace(nextPrompt))
                lines.Add(nextPrompt);
        }

        if (lines.Count == 0) lines.Add(OffTopic(language));
        return new AssistantReply(string.Join("\n\n", lines), ToPayload(evaluation, language));
    }

    private static string? BuildNextPrompt(DraftEvaluation evaluation, string language)
    {
        var parts = new List<string>();
        var courseMissing = evaluation.Missing.Contains(DraftField.Course);
        var scheduleMissing = evaluation.Missing.Contains(DraftField.Schedule);
        var datesMissing = evaluation.Missing.Contains(DraftField.Dates);

        // Surface only blocking issues that are not already explained by the focused step question,
        // plus soft non-blocking hints when they apply to the current step (e.g. Empty course pool).
        var suppressedCodes = new HashSet<string>(StringComparer.Ordinal);
        if (courseMissing)
        {
            suppressedCodes.Add(DraftIssueCodes.CourseNotFound);
            suppressedCodes.Add(DraftIssueCodes.CourseAmbiguous);
            suppressedCodes.Add(DraftIssueCodes.NoOpenCourses);
            suppressedCodes.Add(DraftIssueCodes.NoCoursesInProgram);
        }
        if (scheduleMissing)
            suppressedCodes.Add(DraftIssueCodes.SlotNotInTimetable);
        if (evaluation.Missing.Contains(DraftField.CourseLevel))
            suppressedCodes.Add(DraftIssueCodes.CourseLevelUnclear);

        var immediateBlocking = evaluation.Issues
            .Where(i => i.Blocking && !suppressedCodes.Contains(i.Code))
            .ToList();
        foreach (var issue in immediateBlocking)
            parts.Add(IssueText(issue, language));

        if (evaluation.Missing.Count > 0)
        {
            // Ask only the single highest-priority next step instead of dumping every missing field at once.
            var focus = evaluation.Target == DraftTarget.Course
                ? PriorityCourseMissing(evaluation.Missing)
                : evaluation.Missing[0];

            var suppressedByBlocking =
                (focus == DraftField.Dates && immediateBlocking.Any(i => i.Code is DraftIssueCodes.DatesOutsideProgram or DraftIssueCodes.EndBeforeStart or DraftIssueCodes.ProgramDatesMissing or DraftIssueCodes.SessionsInPast or DraftIssueCodes.NoSessionsInPeriod))
                || (focus == DraftField.Schedule && immediateBlocking.Any(i => i.Code == DraftIssueCodes.ScheduleInvalid))
                || (focus == DraftField.ProgramDates && immediateBlocking.Any(i => i.Code == DraftIssueCodes.ProgramEndBeforeStart))
                || (focus == DraftField.CourseProgram && immediateBlocking.Any(i => i.Code is DraftIssueCodes.ProgramNotFound or DraftIssueCodes.ProgramAmbiguous or DraftIssueCodes.ProgramClosed));

            if (!suppressedByBlocking)
                parts.Add(FocusedQuestion(focus, evaluation, language));
        }
        else if (evaluation.AskMentor && !immediateBlocking.Any(i => i.Code is DraftIssueCodes.MentorNotFound or DraftIssueCodes.MentorAmbiguous or DraftIssueCodes.MentorConflict))
        {
            parts.Add(Pick(language,
                "Bước cuối: bạn muốn gán mentor nào cho lớp này? (chọn bên dưới hoặc bấm Để sau)",
                "Lastly, which mentor should teach this class? (choose below or press Later)"));
        }

        if (parts.Count == 0 && datesMissing)
            parts.Add(FocusedQuestion(DraftField.Dates, evaluation, language));

        return parts.Count == 0 ? null : string.Join("\n", parts);
    }

    private static DraftField PriorityCourseMissing(IReadOnlyList<DraftField> missing)
    {
        if (missing.Contains(DraftField.CourseProgram)) return DraftField.CourseProgram;
        if (missing.Contains(DraftField.CourseLevel)) return DraftField.CourseLevel;
        return missing[0];
    }

    private static string FocusedQuestion(DraftField field, DraftEvaluation evaluation, string language)
    {
        switch (field)
        {
            case DraftField.Course:
                return CourseQuestion(evaluation, language);
            case DraftField.Schedule:
                var slotIssue = evaluation.Issues.FirstOrDefault(i => i.Code == DraftIssueCodes.SlotNotInTimetable);
                var askSlot = evaluation.Choices.Any(c => c.Field == "slot")
                    ? Pick(language, "Bạn chọn ca học bên dưới hoặc cho mình biết thứ và giờ học nhé.",
                        "Pick a time slot below, or tell me the weekdays and hours.")
                    : Pick(language, "Lớp học vào những thứ nào, mấy giờ? (ví dụ: 2 4 6, 19h–21h)",
                        "Which weekdays and hours should the class run? (e.g. Mon Wed Fri, 19:00–21:00)");
                return slotIssue is null ? askSlot : $"{IssueText(slotIssue, language)} {askSlot}";
            case DraftField.ProgramName:
                return Pick(language, "Bạn muốn đặt tên chương trình mới là gì?", "What should the new program be called?");
            case DraftField.ProgramDates:
                var programTitle = evaluation.Program?.Name;
                return string.IsNullOrWhiteSpace(programTitle)
                    ? Pick(language, "Thời gian chương trình: diễn ra từ ngày nào đến ngày nào?",
                        "Program period: which start and end dates should the program run?")
                    : Pick(language, $"Thời gian chương trình: {programTitle} diễn ra từ ngày nào đến ngày nào?",
                        $"Program period: which start and end dates should {programTitle} run?");
            case DraftField.CourseProgram:
                return Pick(language, "Khóa này thuộc chương trình nào? Bạn chọn bên dưới hoặc tạo chương trình mới nhé.",
                    "Which program is this course in? Choose below or create a new program.");
            case DraftField.CourseName:
                return Pick(language, "Bạn muốn đặt tên khóa học là gì?", "What should this course be called?");
            case DraftField.CourseLevel:
                var unclear = evaluation.Issues.FirstOrDefault(i => i.Code == DraftIssueCodes.CourseLevelUnclear);
                return unclear is not null
                    ? IssueText(unclear, language)
                    : Pick(language, "Khóa này trình độ nào? (Nhập môn, Sơ cấp hoặc Trung cấp)", "Which level is this course? (Beginner, Elementary, or Intermediate)");
            default:
                var labels = evaluation.Labels;
                var period = labels.ProgramStart.HasValue && labels.ProgramEnd.HasValue
                    ? $" ({Pick(language, "Chương trình", "Program")}: {Date(labels.ProgramStart)} – {Date(labels.ProgramEnd)})"
                    : string.Empty;
                return Pick(language, $"Lớp học từ ngày nào đến ngày nào?{period}",
                    $"Which start and end dates should the class run?{period}");
        }
    }

    private static string MentorLaterText(string language) =>
        Pick(language, "mentor để sau (chưa sinh buổi học)", "mentor later (no sessions yet)");

    private static List<string> KnownLines(DraftEvaluation evaluation, string language)
    {
        if (evaluation.Target == DraftTarget.Program) return ProgramKnownLines(evaluation, language);
        if (evaluation.Target == DraftTarget.Course) return CourseKnownLines(evaluation, language);
        var draft = evaluation.Draft;
        var labels = evaluation.Labels;
        var known = new List<string>();
        if (labels.CourseName is not null)
        {
            if (draft.BundleToClass && draft.CreatingCourse)
            {
                var levelPart = evaluation.Course?.Level is { } lvl ? $" · {LevelText(lvl, language)}" : string.Empty;
                var programPart = draft.CreatingProgram && evaluation.Program is not null
                    ? Pick(language,
                        $"chương trình mới \"{evaluation.Program.Name}\" ({Date(evaluation.Program.StartDate)} – {Date(evaluation.Program.EndDate)})",
                        $"new program \"{evaluation.Program.Name}\" ({Date(evaluation.Program.StartDate)} – {Date(evaluation.Program.EndDate)})")
                    : labels.ProgramName ?? string.Empty;
                if (!string.IsNullOrWhiteSpace(programPart))
                    known.Add(programPart);
                known.Add(Pick(language,
                    $"khóa mới \"{labels.CourseName}\"{levelPart}",
                    $"new course \"{labels.CourseName}\"{levelPart}"));
            }
            else
            {
                known.Add(Pick(language, $"khóa {labels.CourseName} ({labels.ProgramName})", $"course {labels.CourseName} ({labels.ProgramName})"));
            }
        }
        else if (labels.SelectedProgramName is not null)
            known.Add(Pick(language, $"chương trình {labels.SelectedProgramName}", $"program {labels.SelectedProgramName}"));
        if (!string.IsNullOrWhiteSpace(draft.Name))
            known.Add(draft.NameIsTemplate && labels.CourseName is null
                ? Pick(language, $"tên lớp dự kiến \"{draft.Name}\"", $"tentative class name \"{draft.Name}\"")
                : Pick(language, $"tên lớp \"{draft.Name}\"", $"class name \"{draft.Name}\""));
        if (draft.Slots is { Count: > 0 })
            known.Add(Pick(language, $"lịch {ScheduleText(draft.Slots, language)}", $"schedule {ScheduleText(draft.Slots, language)}"));
        if (draft.StartDate.HasValue || draft.EndDate.HasValue)
            known.Add(Pick(language, $"thời gian {Date(draft.StartDate)} – {Date(draft.EndDate)}", $"period {Date(draft.StartDate)} – {Date(draft.EndDate)}"));
        if (draft.MentorDeferred)
            known.Add(MentorLaterText(language));
        else if (draft.MentorId.HasValue)
        {
            var mentorText = labels.MentorName ?? Pick(language, "đã chọn", "selected");
            known.Add($"mentor {mentorText}");
        }
        else if (!string.IsNullOrWhiteSpace(labels.PendingMentorText))
            known.Add(Pick(language, $"ghi chú mentor \"{labels.PendingMentorText}\"", $"mentor note \"{labels.PendingMentorText}\""));
        if (draft.Capacity.HasValue && draft.Capacity.Value != ClassAssistantLimits.DefaultCapacity)
            known.Add(Pick(language, $"sĩ số {draft.Capacity}", $"capacity {draft.Capacity}"));
        return known;
    }

    private static List<string> ProgramKnownLines(DraftEvaluation evaluation, string language)
    {
        var program = evaluation.Program;
        var known = new List<string>();
        if (program is null) return known;
        if (!string.IsNullOrWhiteSpace(program.Name))
            known.Add($"{Pick(language, "Tên chương trình", "Program name")}: {program.Name}");
        if (program.StartDate.HasValue || program.EndDate.HasValue)
            known.Add($"{Pick(language, "Thời gian chương trình", "Program period")}: {Date(program.StartDate)} – {Date(program.EndDate)}");
        if (!string.IsNullOrWhiteSpace(program.Description))
            known.Add($"{Pick(language, "Mô tả", "Description")}: {program.Description}");
        if (!string.IsNullOrWhiteSpace(program.HopeSchoolLink))
            known.Add($"Hope School: {program.HopeSchoolLink}");
        return known;
    }

    private static List<string> CourseKnownLines(DraftEvaluation evaluation, string language)
    {
        var course = evaluation.Course;
        var known = new List<string>();
        if (course is null) return known;
        if (!string.IsNullOrWhiteSpace(course.ProgramName))
            known.Add($"{Pick(language, "Chương trình", "Program")}: {course.ProgramName}");
        if (!string.IsNullOrWhiteSpace(course.Name))
            known.Add($"{Pick(language, "Tên khóa", "Course name")}: {course.Name}");
        if (course.Level.HasValue)
            known.Add($"{Pick(language, "Trình độ", "Level")}: {LevelText(course.Level.Value, language)}");
        if (!string.IsNullOrWhiteSpace(course.Goal))
            known.Add($"{Pick(language, "Mục tiêu", "Goal")}: {course.Goal}");
        if (!string.IsNullOrWhiteSpace(course.Description))
            known.Add($"{Pick(language, "Mô tả", "Description")}: {course.Description}");
        return known;
    }

    private static List<string> DeltaKnownLines(ClassAssistantDraft before, DraftEvaluation evaluation, string language) =>
        DeltaKnownLinesCore(before, evaluation, language, includeMentorName: true);

    private static List<string> DeltaKnownLinesCore(ClassAssistantDraft before, DraftEvaluation evaluation, string language, bool includeMentorName)
    {
        var after = evaluation.Draft;
        var labels = evaluation.Labels;
        var delta = new List<string>();

        if (!string.IsNullOrWhiteSpace(after.NewProgramName)
            && !string.Equals(before.NewProgramName, after.NewProgramName, StringComparison.Ordinal))
            delta.Add(Pick(language, $"tên chương trình \"{after.NewProgramName}\"", $"program name \"{after.NewProgramName}\""));

        if ((after.ProgramStartDate.HasValue || after.ProgramEndDate.HasValue)
            && (before.ProgramStartDate != after.ProgramStartDate || before.ProgramEndDate != after.ProgramEndDate))
            delta.Add(Pick(language,
                $"thời gian chương trình {Date(after.ProgramStartDate)} – {Date(after.ProgramEndDate)}",
                $"program period {Date(after.ProgramStartDate)} – {Date(after.ProgramEndDate)}"));

        if (after.ProgramId.HasValue && before.ProgramId != after.ProgramId && string.IsNullOrWhiteSpace(after.NewProgramName))
            delta.Add(Pick(language,
                $"chương trình {labels.SelectedProgramName ?? labels.ProgramName ?? string.Empty}".Trim(),
                $"program {labels.SelectedProgramName ?? labels.ProgramName ?? string.Empty}".Trim()));

        if (!string.IsNullOrWhiteSpace(after.NewCourseName)
            && !string.Equals(before.NewCourseName, after.NewCourseName, StringComparison.Ordinal))
            delta.Add(Pick(language, $"tên khóa học \"{after.NewCourseName}\"", $"course name \"{after.NewCourseName}\""));

        if (after.CourseLevel.HasValue && before.CourseLevel != after.CourseLevel)
            delta.Add(Pick(language, $"trình độ {LevelText(after.CourseLevel.Value, language)}", $"level {LevelText(after.CourseLevel.Value, language)}"));

        if (after.CourseId.HasValue && before.CourseId != after.CourseId && labels.CourseName is not null)
            delta.Add(Pick(language, $"khóa học {labels.CourseName} ({labels.ProgramName})", $"course {labels.CourseName} ({labels.ProgramName})"));

        if (!after.NameIsTemplate && !string.IsNullOrWhiteSpace(after.Name)
            && (!string.Equals(before.Name, after.Name, StringComparison.Ordinal) || before.NameIsTemplate))
            delta.Add(Pick(language, $"tên lớp \"{after.Name}\"", $"class name \"{after.Name}\""));

        if (after.Slots is { Count: > 0 } && !ClassAssistantDraftMerger.SameSlots(before.Slots, after.Slots))
            delta.Add(Pick(language, $"lịch {ScheduleText(after.Slots, language)}", $"schedule {ScheduleText(after.Slots, language)}"));

        if ((after.StartDate.HasValue || after.EndDate.HasValue)
            && (before.StartDate != after.StartDate || before.EndDate != after.EndDate))
            delta.Add(Pick(language, $"thời gian học {Date(after.StartDate)} – {Date(after.EndDate)}", $"class dates {Date(after.StartDate)} – {Date(after.EndDate)}"));

        if (after.MentorDeferred && !before.MentorDeferred)
            delta.Add(MentorLaterText(language));
        else if (after.MentorId.HasValue && before.MentorId != after.MentorId)
            delta.Add(includeMentorName && labels.MentorName is not null
                ? $"mentor {labels.MentorName}"
                : Pick(language, "đã chọn mentor", "mentor selected"));
        else if (!string.IsNullOrWhiteSpace(after.MentorText) && !string.Equals(before.MentorText, after.MentorText, StringComparison.Ordinal))
            delta.Add(includeMentorName
                ? Pick(language, $"ghi chú mentor \"{after.MentorText}\"", $"mentor note \"{after.MentorText}\"")
                : Pick(language, "đã ghi chú mentor", "mentor note recorded"));

        if (after.Capacity.HasValue && before.Capacity != after.Capacity)
            delta.Add(Pick(language, $"sĩ số {after.Capacity}", $"capacity {after.Capacity}"));

        return delta;
    }

    public static AssistantReplyWriterContext BuildReplyContext(
        DraftEvaluation evaluation,
        ClassAssistantDraft before,
        string userMessage,
        AssistantIntent intent,
        IReadOnlyList<AssistantHistoryLine> recentMessages,
        string language,
        string fallbackReply)
    {
        var draft = evaluation.Draft;
        var changed = DeltaKnownLinesCore(before, evaluation, language, includeMentorName: false);

        var summary = new List<string>();
        if (!string.IsNullOrWhiteSpace(evaluation.Program?.Name))
            summary.Add($"New Program: {evaluation.Program.Name} ({Date(evaluation.Program.StartDate)} – {Date(evaluation.Program.EndDate)})");
        else if (!string.IsNullOrWhiteSpace(evaluation.Labels.ProgramName))
            summary.Add($"Program: {evaluation.Labels.ProgramName}");

        if (!string.IsNullOrWhiteSpace(evaluation.Course?.Name))
            summary.Add($"New Course: {evaluation.Course.Name}");
        else if (!string.IsNullOrWhiteSpace(evaluation.Labels.CourseName))
            summary.Add($"Course: {evaluation.Labels.CourseName}");

        if (!string.IsNullOrWhiteSpace(draft.Name))
            summary.Add($"Class name: {draft.Name}{(draft.NameIsTemplate ? " (auto)" : string.Empty)}");
        if (draft.Slots is { Count: > 0 })
            summary.Add($"Weekly schedule: {ScheduleText(draft.Slots, language)}");
        if (draft.StartDate.HasValue && draft.EndDate.HasValue)
            summary.Add($"Class period: {Date(draft.StartDate)} – {Date(draft.EndDate)}");

        string SanitizeIssue(DraftIssue issue)
        {
            if (issue.Code is DraftIssueCodes.MentorConflict or DraftIssueCodes.MentorAmbiguous or DraftIssueCodes.MentorNotFound)
                return issue.Code switch
                {
                    DraftIssueCodes.MentorConflict => Pick(language,
                        "Mentor đã chọn đang bị trùng lịch với khung giờ này. Bạn có thể chọn mentor gợi ý bên dưới hoặc để sau.",
                        "The selected mentor has a schedule conflict at these times. Please choose another mentor below or assign later."),
                    DraftIssueCodes.MentorAmbiguous => Pick(language,
                        "Có nhiều mentor phù hợp với tên bạn nhập. Hãy chọn một người bên dưới.",
                        "Multiple mentors match that name. Please select one below."),
                    _ => Pick(language,
                        "Không tìm thấy mentor khớp với tên bạn nhập đang hoạt động. Bạn có thể chọn từ danh sách bên dưới hoặc để sau.",
                        "No active mentor matched that name. Please pick one below or assign later.")
                };
            return IssueText(issue, language);
        }

        var blocking = evaluation.Issues.Where(i => i.Blocking).Select(SanitizeIssue).ToList();
        var warnings = evaluation.Issues.Where(i => !i.Blocking).Select(SanitizeIssue).ToList();
        var nonMentorChoices = evaluation.Choices
            .Where(c => c.Field != "mentor")
            .Select(c => c.Label)
            .ToList();
        var hasMentorChoices = evaluation.Choices.Any(c => c.Field == "mentor");
        var period = evaluation.Labels.ProgramStart.HasValue && evaluation.Labels.ProgramEnd.HasValue
            ? $"{Date(evaluation.Labels.ProgramStart)} – {Date(evaluation.Labels.ProgramEnd)}"
            : null;

        return new AssistantReplyWriterContext(
            language,
            userMessage,
            intent,
            evaluation.Target,
            draft.BundleToClass,
            draft.CreatingProgram,
            draft.CreatingCourse,
            changed,
            summary,
            ClassAssistantPrompt.AskingHint(draft),
            evaluation.Missing.Select(m => m.ToString()).ToList(),
            blocking,
            warnings,
            nonMentorChoices,
            hasMentorChoices,
            evaluation.CanConfirm,
            evaluation.SessionsPreviewCount,
            draft.MentorDeferred,
            draft.MentorId.HasValue,
            period,
            recentMessages.Where(m => m.Role == AssistantMessageRole.User).Select(m => m.Text).ToList(),
            fallbackReply);
    }

    private static string LevelText(CourseLevel level, string language) => level switch
    {
        CourseLevel.Beginner => Pick(language, "Nhập môn", "Beginner"),
        CourseLevel.Elementary => Pick(language, "Sơ cấp", "Elementary"),
        _ => Pick(language, "Trung cấp", "Intermediate")
    };

    /// <summary>"Mon, Wed, Fri · 19:00–21:00" grouped by time; days without a time say so.</summary>
    public static string ScheduleText(IEnumerable<DraftSlot> slots, string language)
    {
        var groups = slots
            .OrderBy(s => ScheduleFormatter.GetVietnameseDaySortOrder(s.Day)).ThenBy(s => s.Start)
            .GroupBy(s => (s.Start, s.End)).ToList();
        return string.Join("; ", groups.Select(group =>
        {
            var days = string.Join(", ", group.Select(s => English(language) ? EnglishDay(s.Day) : ScheduleFormatter.ToVietnameseDayOfWeek(s.Day)));
            var time = group.Key.Start.HasValue && group.Key.End.HasValue
                ? $"{group.Key.Start:HH\\:mm}–{group.Key.End:HH\\:mm}"
                : group.Key.Start.HasValue ? $"{group.Key.Start:HH\\:mm}" : Pick(language, "chưa có giờ", "no time yet");
            return $"{days} · {time}";
        }));
    }

    private static string EnglishDay(DayOfWeek day) => Enum.IsDefined(day) ? day.ToString()[..3] : "?";

    /// <summary>
    /// The planned sessions for the review card, only when the evaluation counted them (dates and complete slots known).
    /// Capped because the payload is stored as jsonb on every message; the count in the draft stays the full number.
    /// </summary>
    private static IReadOnlyList<ClassAssistantSessionPreviewDto>? SessionsPreviewOf(DraftEvaluation evaluation)
    {
        var draft = evaluation.Draft;
        if (evaluation.SessionsPreviewCount is not > 0 || draft.StartDate is not { } start || draft.EndDate is not { } end
            || draft.Slots is not { Count: > 0 } slots || slots.Any(s => s.Start is null || s.End is null))
            return null;

        return ClassAssistantSchedule
            .PreviewSessions(start, end, slots.Select(s => (s.Day, s.Start!.Value, s.End!.Value)), ClassAssistantLimits.MaxSessionsPreview)
            .Select(s => new ClassAssistantSessionPreviewDto(s.Date, s.Start, s.End)).ToList();
    }

    public static ClassAssistantPayloadDto ToPayload(DraftEvaluation evaluation, string language)
    {
        var draft = evaluation.Draft;
        var labels = evaluation.Labels;
        var slots = (draft.Slots ?? [])
            .Select(s => new ClassAssistantDraftSlotDto(s.Day, s.Start, s.End)).ToList();
        var dto = new ClassAssistantDraftDto(
            draft.CourseId, labels.CourseName, labels.ProgramName, draft.Name, draft.NameIsTemplate,
            draft.StartDate, draft.EndDate, slots, draft.MentorId, labels.MentorName, draft.MentorDeferred,
            draft.Capacity ?? ClassAssistantLimits.DefaultCapacity, evaluation.SessionsPreviewCount, labels.PendingMentorText,
            labels.ProgramStart, labels.ProgramEnd, SessionsPreviewOf(evaluation));
        return new ClassAssistantPayloadDto(dto, evaluation.Missing, evaluation.Issues, evaluation.Choices,
            evaluation.AskMentor, evaluation.CanConfirm,
            evaluation.Issues.Select(issue => new ClassAssistantNoticeDto(IssueText(issue, language), issue.Blocking, issue.Code)).ToList(),
            evaluation.Target, evaluation.Program, evaluation.Course, evaluation.Draft.Awaiting,
            draft.BundleToClass, draft.CreatingProgram, draft.CreatingCourse);
    }

    private static string CourseQuestion(DraftEvaluation evaluation, string language)
    {
        var labels = evaluation.Labels;
        if (evaluation.Draft.BrowsePrograms)
            return Pick(language,
                "Bạn muốn tạo lớp thuộc chương trình nào bên dưới, hay tạo chương trình/khóa mới?",
                "Which program below should the class belong to, or would you like to create a new one?");
        if (labels.SelectedProgramName is not null)
        {
            return labels.CoursesInSelectedProgramCount == 0
                ? Pick(language,
                    $"Chương trình {labels.SelectedProgramName} chưa có khóa học nào — bạn bấm Tạo khóa học mới bên dưới nhé.",
                    $"Program {labels.SelectedProgramName} has no courses yet — press Create a new course below.")
                : Pick(language,
                    $"Bạn muốn chọn khóa nào trong {labels.SelectedProgramName}, hay tạo khóa mới?",
                    $"Which course in {labels.SelectedProgramName} would you like to choose, or create a new one?");
        }
        if (labels.TotalOpenCoursesCount == 0)
            return Pick(language,
                "Hiện chưa có khóa mở nào — bạn muốn tạo khóa mới (hoặc chương trình mới) trước không?",
                "There are no open courses yet — would you like to create a new course (or program) first?");
        if (labels.HasRelatedCourseMatches && !string.IsNullOrWhiteSpace(evaluation.Draft.CourseText))
        {
            var typed = evaluation.Draft.CourseText!.Trim();
            if (evaluation.Issues.Any(i => i.Code == DraftIssueCodes.CourseAmbiguous))
                return Pick(language,
                    $"Có nhiều khóa khớp \"{typed}\". Bạn chọn một khóa bên dưới, lọc theo chương trình hay tạo khóa mới?",
                    $"Several courses match \"{typed}\". Pick one below, browse by program, or create a new course?");

            var draft = evaluation.Draft;
            if (!draft.NameIsTemplate && !string.IsNullOrWhiteSpace(draft.Name)
                && string.Equals(AssistantText.Fold(draft.Name), AssistantText.Fold(draft.CourseText), StringComparison.Ordinal))
            {
                return Pick(language,
                    $"Lớp \"{draft.Name}\" bạn muốn xếp vào khóa học gợi ý nào bên dưới, lọc theo chương trình hay tạo khóa mới?",
                    $"Which suggested course below is class \"{draft.Name}\" for, browse by program, or create a new course?");
            }
            return Pick(language,
                "Mình gợi ý các khóa liên quan bên dưới — bạn muốn chọn khóa nào, lọc theo chương trình hay tạo khóa mới?",
                "Here are the closest courses below — pick one, browse by program, or create a new course?");
        }
        if (!evaluation.Draft.NameIsTemplate && !string.IsNullOrWhiteSpace(evaluation.Draft.Name)
            && string.Equals(AssistantText.Fold(evaluation.Draft.Name), AssistantText.Fold(evaluation.Draft.CourseText), StringComparison.Ordinal))
        {
            return Pick(language,
                $"Lớp \"{evaluation.Draft.Name}\" bạn muốn xếp vào khóa học nào bên dưới, lọc theo chương trình hay tạo khóa mới?",
                $"Which course below is class \"{evaluation.Draft.Name}\" for, browse by program, or create a new course?");
        }
        if (evaluation.Issues.Any(i => i.Code == DraftIssueCodes.CourseNotFound) && !string.IsNullOrWhiteSpace(evaluation.Draft.CourseText))
        {
            var typed = evaluation.Draft.CourseText!.Trim();
            return Pick(language,
                $"Mình chưa tìm thấy khóa học \"{typed}\". Bạn muốn chọn một khóa bên dưới, lọc theo chương trình hay tạo khóa mới?",
                $"I could not find a course matching \"{typed}\". Pick a course below, browse by program, or create a new course?");
        }
        return Pick(language,
            "Trước hết, lớp này thuộc khóa học nào? Chọn bên dưới, lọc theo chương trình hoặc tạo khóa mới nhé.",
            "First, which course is this class for? Pick below, browse by program, or create a new course.");
    }

    public static AssistantReply ComposeInquiry(
        DraftEvaluation evaluation,
        AssistantInterpretation interpretation,
        IReadOnlyList<AssistantCourseOption> courses,
        IReadOnlyList<AssistantProgramOption> programs,
        IReadOnlyList<ClassAssistantDraftEvaluator.MentorInfo> mentors,
        string language,
        DraftTarget? awaitingReminder = null)
    {
        var draft = evaluation.Draft;
        var extraChoices = new List<DraftChoice>();
        var lines = new List<string>();
        var topic = interpretation.InquiryTopic ?? AssistantInquiryTopic.Requirements;

        switch (topic)
        {
            case AssistantInquiryTopic.Programs:
            {
                var openList = programs.Take(ClassAssistantLimits.MaxCourseChoices).ToList();
                if (openList.Count == 0)
                {
                    lines.Add(Pick(language,
                        "Hiện chưa có chương trình nào đang mở. Bạn có thể tạo chương trình mới ngay tại đây.",
                        "There are no open programs yet. You can create a new program right here."));
                }
                else
                {
                    lines.Add(Pick(language, "Các chương trình đang mở hiện có:", "Currently open programs:"));
                    foreach (var p in openList)
                    {
                        var period = p.StartDate.HasValue && p.EndDate.HasValue ? $" ({Date(p.StartDate)} – {Date(p.EndDate)})" : string.Empty;
                        lines.Add($"- {p.Name}{period}");
                        extraChoices.Add(AssistantDraftParts.ProgramChoice(p));
                    }
                    lines.Add(Pick(language, "Bạn muốn dùng chương trình nào, hay tạo chương trình mới?", "Which program would you like to use, or create a new one?"));
                }
                if (!draft.ProgramCreated && awaitingReminder is null)
                    extraChoices.Add(AssistantDraftParts.NewProgramChoice(interpretation.ProgramText, language));
                break;
            }
            case AssistantInquiryTopic.Courses:
            {
                IEnumerable<AssistantCourseOption> query = courses;
                if (interpretation.ProgramId.HasValue)
                    query = query.Where(c => c.ProgramId == interpretation.ProgramId.Value);
                else if (!string.IsNullOrWhiteSpace(interpretation.ProgramText))
                    query = query.Where(c => AssistantText.MatchesQuery(c.ProgramName, interpretation.ProgramText));
                if (!string.IsNullOrWhiteSpace(interpretation.CourseText))
                    query = query.Where(c => AssistantText.MatchesQuery(c.CourseName, interpretation.CourseText));

                var matched = query.Take(ClassAssistantLimits.MaxCourseChoices).ToList();
                if (matched.Count == 0)
                {
                    lines.Add(Pick(language,
                        "Hiện chưa có khóa học đang mở nào khớp với yêu cầu của bạn.",
                        "There are no open courses matching your query."));
                }
                else
                {
                    lines.Add(Pick(language, "Các khóa học đang mở hiện có:", "Available open courses:"));
                    foreach (var c in matched)
                    {
                        lines.Add($"- {c.CourseName} · {c.ProgramName}");
                        extraChoices.Add(new DraftChoice("course", c.Id.ToString(CultureInfo.InvariantCulture), $"{c.CourseName} · {c.ProgramName}"));
                    }
                    lines.Add(Pick(language, "Bạn muốn chọn khóa nào bên dưới, hay tạo khóa mới?", "Which course below would you like to pick, or create a new one?"));
                }
                if (!draft.CourseCreated && awaitingReminder is null)
                    extraChoices.Add(AssistantDraftParts.NewCourseChoice(interpretation.CourseText, language));
                break;
            }
            case AssistantInquiryTopic.Slots:
            {
                var slots = evaluation.Labels.Timetable.Slots;
                if (slots.Count == 0)
                {
                    lines.Add(Pick(language,
                        "Trường chưa cấu hình khung ca cố định, nên bạn có thể nhập giờ học tự do (ví dụ 19:00–21:00).",
                        "The school has not fixed time slots yet, so you can enter any valid hours (for example 19:00–21:00)."));
                }
                else
                {
                    var rule = evaluation.Labels.Timetable.IsConfigured
                        ? Pick(language, "Các ca học hợp lệ của trường:", "Valid school time slots:")
                        : Pick(language, "Các ca học gợi ý của trường (hoặc nhập giờ khác):", "Suggested school time slots (or enter custom hours):");
                    lines.Add(rule);
                    foreach (var s in slots)
                    {
                        var label = $"{s.StartTime:HH\\:mm}–{s.EndTime:HH\\:mm}";
                        lines.Add($"- {Pick(language, "Ca", "Slot")} {s.Number}: {label}");
                        if (draft.Target == DraftTarget.Class && awaitingReminder is null)
                            extraChoices.Add(new DraftChoice("slot", $"{s.StartTime:HH\\:mm}-{s.EndTime:HH\\:mm}", label));
                    }
                }
                break;
            }
            case AssistantInquiryTopic.Mentors:
            {
                var filtered = string.IsNullOrWhiteSpace(interpretation.MentorText)
                    ? mentors.OrderBy(m => m.FullName, StringComparer.Create(CultureInfo.GetCultureInfo("vi-VN"), true))
                        .Take(ClassAssistantLimits.MaxMentorSuggestions).ToList()
                    : ClassAssistantDraftEvaluator.FindMentorsByText(mentors, interpretation.MentorText!)
                        .OrderBy(m => m.FullName, StringComparer.Create(CultureInfo.GetCultureInfo("vi-VN"), true))
                        .Take(ClassAssistantLimits.MaxMentorSuggestions).ToList();
                if (filtered.Count == 0)
                {
                    lines.Add(Pick(language,
                        "Mình không tìm thấy mentor nào khớp yêu cầu đang hoạt động.",
                        "I could not find any matching active mentors."));
                }
                else
                {
                    lines.Add(Pick(language, "Các mentor đang hoạt động khớp yêu cầu:", "Matching active mentors:"));
                    foreach (var m in filtered)
                    {
                        lines.Add($"- {m.FullName}");
                        if (draft.Target == DraftTarget.Class && awaitingReminder is null)
                            extraChoices.Add(new DraftChoice("mentor", m.Id.ToString(CultureInfo.InvariantCulture), m.FullName));
                    }
                    lines.Add(Pick(language,
                        "Lưu ý: lịch rảnh cụ thể sẽ được đối soát tự động khi có đủ khóa học, lịch tuần và ngày học.",
                        "Note: schedule conflicts will be checked automatically once the course, schedule and dates are set."));
                }
                break;
            }
            default:
            {
                var step = awaitingReminder ?? interpretation.Target ?? draft.Target;
                lines.Add(step switch
                {
                    DraftTarget.Program => Pick(language,
                        "Để tạo chương trình mới, cần: Tên chương trình và Ngày bắt đầu – kết thúc (mô tả và link Hope School là tùy chọn; tạo xong chương trình sẽ đang hoạt động (Active)).",
                        "To create a program, we need: Program name and Start–End dates (description and Hope School link are optional; created as Active)."),
                    DraftTarget.Course => Pick(language,
                        "Để tạo khóa học mới, cần: Chương trình, Tên khóa và Trình độ (Nhập môn / Sơ cấp / Trung cấp; mục tiêu và mô tả là tùy chọn).",
                        "To create a course, we need: Program, Course name and Level (Beginner / Elementary / Intermediate; goal and description are optional)."),
                    _ => Pick(language,
                        "Để tạo lớp mới, cần: Khóa học, Lịch học hàng tuần và Ngày bắt đầu – kết thúc. Tên lớp và Sĩ số (30) có mặc định; Mentor có thể chọn hoặc để sau.",
                        "To create a class, we need: Course, Weekly schedule and Start–End dates. Class name and Capacity (30) have defaults; Mentor is optional.")
                });
                break;
            }
        }

        if (awaitingReminder is { } next)
        {
            lines.Add(AwaitingReminder(next, language));
            return new AssistantReply(string.Join('\n', lines), AwaitingPayload(evaluation, language));
        }

        var mergedChoices = extraChoices.Count > 0
            ? extraChoices.Concat(evaluation.Choices.Where(c => !extraChoices.Any(e => e.Field == c.Field && e.Value == c.Value))).ToList()
            : evaluation.Choices.ToList();
        return new AssistantReply(string.Join('\n', lines), ToPayload(evaluation, language) with { Choices = mergedChoices });
    }

    public static string IssueText(DraftIssue issue, string language)
    {
        string Arg(string key) => issue.Args.TryGetValue(key, out var value) ? value : string.Empty;
        string Quoted(string key) => string.IsNullOrWhiteSpace(Arg(key)) ? string.Empty : $" \"{Arg(key)}\"";

        return issue.Code switch
        {
            DraftIssueCodes.CourseNotFound => Pick(language,
                $"Mình không tìm thấy khóa học{Quoted("text")} đang mở để tạo lớp.",
                $"I could not find an open course{Quoted("text")} to create the class in."),
            DraftIssueCodes.CourseAmbiguous => Pick(language,
                $"Có nhiều khóa học khớp{Quoted("text")}. Chọn một khóa bên dưới.",
                $"Several courses match{Quoted("text")}. Choose one below."),
            DraftIssueCodes.NoCoursesInProgram => Pick(language,
                $"Chương trình {Arg("program")} hiện chưa có khóa học nào. Hãy tạo khóa học mới bên dưới.",
                $"Program {Arg("program")} has no courses yet. Create a new course below."),
            DraftIssueCodes.NoOpenCourses => Pick(language,
                "Hiện chưa có khóa học nào đang mở trên hệ thống.",
                "There are no open courses in the system yet."),
            DraftIssueCodes.ProgramDatesMissing => Pick(language,
                $"Chương trình {Arg("program")} chưa có ngày bắt đầu và kết thúc. Hãy đặt ngày cho chương trình trước khi tạo lớp.",
                $"The program {Arg("program")} has no start and end dates. Set the program dates before creating a class."),
            DraftIssueCodes.DatesOutsideProgram => Pick(language,
                $"Ngày học phải nằm trong thời gian của chương trình ({Arg("programStart")} – {Arg("programEnd")}).",
                $"Class dates must be within the program period ({Arg("programStart")} – {Arg("programEnd")})."),
            DraftIssueCodes.EndBeforeStart => Pick(language,
                "Ngày kết thúc không được trước ngày bắt đầu.",
                "The end date cannot be before the start date."),
            DraftIssueCodes.SessionsInPast => Pick(language,
                $"Buổi học đầu tiên ({Arg("date")} {Arg("time")}) đã qua. Hãy chọn ngày bắt đầu muộn hơn.",
                $"The first session ({Arg("date")} {Arg("time")}) is already in the past. Choose a later start date."),
            DraftIssueCodes.NoSessionsInPeriod => Pick(language,
                "Khoảng ngày này không có buổi học nào khớp với lịch tuần.",
                "No session falls in this period with the weekly schedule."),
            DraftIssueCodes.SlotNotInTimetable => SlotNotInTimetable(issue, language),
            DraftIssueCodes.ScheduleInvalid => ScheduleInvalid(issue, language),
            DraftIssueCodes.MentorNotFound => Pick(language,
                $"Mình không tìm thấy mentor{Quoted("text")} đang hoạt động. Chọn một mentor bên dưới hoặc để sau.",
                $"I could not find an active mentor{Quoted("text")}. Choose one below or assign later."),
            DraftIssueCodes.MentorAmbiguous => Pick(language,
                $"Có nhiều mentor khớp{Quoted("text")}. Chọn một người bên dưới.",
                $"Several mentors match{Quoted("text")}. Choose one below."),
            // The English reason from the conflict checker is only for logs; the user sees this localized sentence.
            DraftIssueCodes.MentorConflict => Pick(language,
                $"{Arg("mentor")} đã có lịch trùng với khung giờ này. Chọn mentor khác hoặc để sau.",
                $"{Arg("mentor")} already has a clashing schedule at these times. Choose another mentor or assign later."),
            DraftIssueCodes.DuplicateClassName => Pick(language,
                $"Lớp \"{Arg("name")}\" đã có sẵn trong khóa học này. Bạn vẫn tạo được nhưng nên đổi tên để dễ phân biệt.",
                $"A class named \"{Arg("name")}\" already exists in this course. You can still create it, though renaming helps distinguish classes."),
            DraftIssueCodes.CapacityOutOfRange => Pick(language,
                $"Sĩ số phải từ 1 đến {ClassAssistantLimits.MaxCapacity}.",
                $"Capacity must be between 1 and {ClassAssistantLimits.MaxCapacity}."),
            DraftIssueCodes.NameInvalid => Pick(language,
                $"Tên lớp phải từ 1 đến {ClassAssistantLimits.MaxNameLength} ký tự.",
                $"The class name must be 1 to {ClassAssistantLimits.MaxNameLength} characters."),
            DraftIssueCodes.ProgramNameTooLong => Pick(language,
                $"Tên chương trình phải từ 1 đến {ClassAssistantLimits.MaxNameLength} ký tự.",
                $"The program name must be 1 to {ClassAssistantLimits.MaxNameLength} characters."),
            DraftIssueCodes.ProgramEndBeforeStart => Pick(language,
                "Ngày kết thúc của chương trình không được trước ngày bắt đầu.",
                "The program end date cannot be before the start date."),
            DraftIssueCodes.ProgramDescriptionTooLong => Pick(language,
                $"Mô tả chương trình tối đa {ClassAssistantLimits.MaxProgramDescriptionLength} ký tự.",
                $"The program description can have at most {ClassAssistantLimits.MaxProgramDescriptionLength} characters."),
            DraftIssueCodes.HopeSchoolLinkTooLong => Pick(language,
                $"Link Hope School tối đa {ClassAssistantLimits.MaxHopeSchoolLinkLength} ký tự.",
                $"The Hope School link can have at most {ClassAssistantLimits.MaxHopeSchoolLinkLength} characters."),
            DraftIssueCodes.DuplicateProgramName => Pick(language,
                $"Chương trình \"{Arg("name")}\" đã có sẵn trên hệ thống. Bạn vẫn tạo mới được hoặc dùng bản có sẵn.",
                $"A program named \"{Arg("name")}\" already exists. You can still create a new one or use the existing program."),
            DraftIssueCodes.ProgramNotFound => Pick(language,
                $"Mình không tìm thấy chương trình{Quoted("text")} đang mở.",
                $"I could not find an open program{Quoted("text")}."),
            DraftIssueCodes.ProgramAmbiguous => Pick(language,
                $"Có nhiều chương trình khớp{Quoted("text")}. Chọn một chương trình bên dưới.",
                $"Several programs match{Quoted("text")}. Choose one below."),
            DraftIssueCodes.ProgramClosed => Pick(language,
                "Chương trình này đã hoàn thành hoặc đã lưu trữ nên không thể tạo khóa học trong đó.",
                "This program is completed or archived, so a course cannot be created in it."),
            DraftIssueCodes.CourseNameTooLong => Pick(language,
                $"Tên khóa phải từ 1 đến {ClassAssistantLimits.MaxNameLength} ký tự.",
                $"The course name must be 1 to {ClassAssistantLimits.MaxNameLength} characters."),
            DraftIssueCodes.CourseGoalTooLong => Pick(language,
                $"Mục tiêu khóa học tối đa {ClassAssistantLimits.MaxCourseGoalLength} ký tự.",
                $"The course goal can have at most {ClassAssistantLimits.MaxCourseGoalLength} characters."),
            DraftIssueCodes.CourseDescriptionTooLong => Pick(language,
                $"Mô tả khóa học tối đa {ClassAssistantLimits.MaxCourseDescriptionLength} ký tự.",
                $"The course description can have at most {ClassAssistantLimits.MaxCourseDescriptionLength} characters."),
            DraftIssueCodes.DuplicateCourseName => Pick(language,
                $"Khóa học \"{Arg("name")}\" đã có sẵn trong chương trình này. Bạn vẫn tạo mới được hoặc dùng bản có sẵn.",
                $"A course named \"{Arg("name")}\" already exists in this program. You can still create a new one or use the existing course."),
            DraftIssueCodes.CourseLevelUnclear => Pick(language,
                $"Mình chưa hiểu trình độ{Quoted("text")}. Chọn Nhập môn, Sơ cấp hoặc Trung cấp bên dưới.",
                $"I did not understand the level{Quoted("text")}. Choose Beginner, Elementary or Intermediate below."),
            _ => issue.Code
        };
    }

    /// <summary>Written from the reason code only; the source sentence in Args["detail"] is for logs and never shown.</summary>
    private static string ScheduleInvalid(DraftIssue issue, string language)
    {
        string Arg(string key) => issue.Args.TryGetValue(key, out var value) ? value : string.Empty;
        // Args hold the English weekday name; the Vietnamese reply uses T2..CN.
        string Day() => Enum.TryParse<DayOfWeek>(Arg("day"), out var day)
            ? English(language) ? day.ToString() : ScheduleFormatter.ToVietnameseDayOfWeek(day)
            : Arg("day");
        return Arg("reason") switch
        {
            ScheduleInvalidReasons.EndNotAfterStart => Pick(language,
                $"Giờ kết thúc ({Arg("end")}) phải sau giờ bắt đầu ({Arg("start")}) vào {Day()}.",
                $"The end time ({Arg("end")}) must be after the start time ({Arg("start")}) on {Day()}."),
            ScheduleInvalidReasons.TooManySlots => Pick(language,
                $"Lịch tuần chỉ được tối đa {ClassAssistantLimits.MaxWeeklySlots} ca.",
                $"Use at most {ClassAssistantLimits.MaxWeeklySlots} weekly slots."),
            ScheduleInvalidReasons.SummaryTooLong => Pick(language,
                $"Phần tóm tắt lịch tuần dài quá {ClassAssistantLimits.MaxScheduleSummaryLength} ký tự. Hãy dùng ít khung giờ khác nhau hơn.",
                $"The weekly schedule summary is longer than {ClassAssistantLimits.MaxScheduleSummaryLength} characters. Use fewer distinct time slots."),
            ScheduleInvalidReasons.OverlappingSlots => Pick(language,
                $"Có hai ca trùng giờ vào {Day()}.",
                $"Two slots overlap on {Day()}."),
            _ => Pick(language, "Lịch tuần chưa hợp lệ.", "The weekly schedule is not valid.")
        };
    }

    private static string SlotNotInTimetable(DraftIssue issue, string language)
    {
        issue.Args.TryGetValue("start", out var start);
        issue.Args.TryGetValue("end", out var end);
        issue.Args.TryGetValue("suggestion", out var suggestion);
        var time = string.IsNullOrEmpty(end) ? start : $"{start}–{end}";
        var hint = string.IsNullOrEmpty(suggestion)
            ? string.Empty
            : Pick(language, $" Ca gần nhất: {suggestion}.", $" Closest slot: {suggestion}.");
        return Pick(language, $"Giờ {time} không khớp ca nào của trường.{hint}",
            $"{time} does not match any time slot of the school.{hint}");
    }

    /// <summary>"The draft is still missing: Course, Weekly schedule." for a confirm that cannot go ahead.</summary>
    public static string MissingText(IEnumerable<DraftField> missing, string language)
    {
        var names = missing.Select(field => field switch
        {
            DraftField.Course => Pick(language, "Khóa học", "Course"),
            DraftField.Schedule => Pick(language, "Lịch tuần", "Weekly schedule"),
            DraftField.ProgramName => Pick(language, "Tên chương trình", "Program name"),
            DraftField.ProgramDates => Pick(language, "Thời gian chương trình", "Program period"),
            DraftField.CourseProgram => Pick(language, "Chương trình", "Program"),
            DraftField.CourseName => Pick(language, "Tên khóa", "Course name"),
            DraftField.CourseLevel => Pick(language, "Trình độ", "Course level"),
            _ => Pick(language, "Ngày học", "Dates")
        });
        return Pick(language, $"Bản nháp còn thiếu: {string.Join(", ", names)}.",
            $"The draft is still missing: {string.Join(", ", names)}.");
    }

    public static string OffTopic(string language) =>
        Pick(language, "Mình hỗ trợ tạo chương trình, khóa học, lớp học và tra cứu thông tin lớp, lịch dạy của mentor. Câu này mình chưa xử lý được, bạn thử lại hoặc diễn đạt khác nhé.",
            "I can create programs, courses and classes, and look up classes and mentor schedules. I could not handle this message; please try again or rephrase it.");

    public static string LookupUnanswered(string language) =>
        Pick(language, "Mình chưa trả lời được câu này, bạn hỏi lại giúp mình nhé.",
            "I could not answer that; please ask again.");

    public static string AiUnavailable(string language) =>
        Pick(language, "AI chưa trả lời được. Bạn thử lại, hoặc tạo thủ công.",
            "The assistant could not answer. Try again, or create it manually.");

    public static string AiUnavailable(string language, string? errorCode) =>
        errorCode == AssistantErrorCodes.Timeout ? AiTimedOut(language) : AiUnavailable(language);

    public static string AiTimedOut(string language) =>
        Pick(language, "AI đang quá tải hoặc phản hồi chậm. Bạn thử lại sau ít phút, hoặc tạo thủ công.",
            "The AI is busy or responding slowly. Try again in a few minutes, or create it manually.");

    public static string NotConfigured(string language) =>
        Pick(language, "Trợ lý AI chưa được bật trên máy chủ này.", "The AI assistant is not enabled on this server.");

    public static string ClassCreated(
        string className,
        int sessionsCount,
        bool mentorDeferred,
        string language,
        string? createdProgramName = null,
        string? createdCourseName = null)
    {
        if (!string.IsNullOrWhiteSpace(createdProgramName) && !string.IsNullOrWhiteSpace(createdCourseName))
        {
            return mentorDeferred
                ? Pick(language,
                    $"Đã tạo chương trình {createdProgramName}, khóa học {createdCourseName} và lớp {className}. Chưa sinh buổi học vì chưa có mentor.",
                    $"Created program {createdProgramName}, course {createdCourseName} and class {className}. No sessions yet because no mentor is assigned.")
                : Pick(language,
                    $"Đã tạo chương trình {createdProgramName}, khóa học {createdCourseName} và lớp {className} với {sessionsCount} buổi học.",
                    $"Created program {createdProgramName}, course {createdCourseName} and class {className} with {sessionsCount} sessions.");
        }
        if (!string.IsNullOrWhiteSpace(createdCourseName))
        {
            return mentorDeferred
                ? Pick(language,
                    $"Đã tạo khóa học {createdCourseName} và lớp {className}. Chưa sinh buổi học vì chưa có mentor.",
                    $"Created course {createdCourseName} and class {className}. No sessions yet because no mentor is assigned.")
                : Pick(language,
                    $"Đã tạo khóa học {createdCourseName} và lớp {className} với {sessionsCount} buổi học.",
                    $"Created course {createdCourseName} and class {className} with {sessionsCount} sessions.");
        }
        return mentorDeferred
            ? Pick(language, $"Đã tạo lớp {className}. Chưa sinh buổi học vì chưa có mentor.",
                $"Created class {className}. No sessions yet because no mentor is assigned.")
            : Pick(language, $"Đã tạo lớp {className} với {sessionsCount} buổi học.",
                $"Created class {className} with {sessionsCount} sessions.");
    }

    public static string ProgramCreated(string name, string language) =>
        Pick(language, $"Đã tạo chương trình {name}. Bạn có muốn tạo khóa học cho chương trình này không?",
            $"Created program {name}. Do you want to create a course in this program?");

    public static string CourseCreated(string name, string language) =>
        Pick(language, $"Đã tạo khóa {name}. Bạn có muốn tiếp tục tạo lớp cho khóa này không?",
            $"Created course {name}. Do you want to continue with a class for this course?");

    public static IReadOnlyList<DraftChoice> ContinueChoices(string language) =>
    [
        new("continue", string.Empty, Pick(language, "Có", "Yes")),
        new("finish", string.Empty, Pick(language, "Không", "No"))
    ];

    public static string Finished(string language) =>
        Pick(language, "Đã kết thúc. Bấm + Mới nếu muốn tạo thêm.", "Done. Press + New to create something else.");

    /// <summary>The question of the step the user is being asked about, repeated when they type something else.</summary>
    public static string AwaitingReminder(DraftTarget next, string language) => next == DraftTarget.Course
        ? Pick(language, "Bạn có muốn tạo khóa học cho chương trình này không?", "Do you want to create a course in this program?")
        : Pick(language, "Bạn có muốn tiếp tục tạo lớp cho khóa này không?", "Do you want to continue with a class for this course?");

    /// <summary>
    /// The payload of an answer while a yes/no question is open: no draft card, no create button, only the two buttons.
    /// Awaiting still comes from the draft, so the UI hides the card.
    /// </summary>
    public static ClassAssistantPayloadDto AwaitingPayload(DraftEvaluation evaluation, string language) =>
        ToPayload(evaluation, language) with
        {
            Missing = [],
            Issues = [],
            Notices = null,
            Choices = ContinueChoices(language),
            AskMentor = false,
            CanConfirm = false
        };

    /// <summary>A conversation makes at most one program and one course; asking for a second one is refused with this.</summary>
    public static string AlreadyCreated(DraftTarget kind, string language) => kind == DraftTarget.Program
        ? Pick(language, "Cuộc trò chuyện này đã tạo một chương trình. Bấm + Mới để tạo chương trình khác.",
            "This conversation already created a program. Press + New to create another.")
        : Pick(language, "Cuộc trò chuyện này đã tạo một khóa học. Bấm + Mới để tạo khóa học khác.",
            "This conversation already created a course. Press + New to create another.");

    public static string WrongStep(string language) =>
        Pick(language, "Bản nháp đã sang bước khác. Mở lại cuộc trò chuyện rồi thử lại.",
            "The draft has moved to another step. Reopen the conversation and try again.");

    public static string DraftTargetMissing(string language) =>
        Pick(language, "Khóa học hoặc mentor trong bản nháp không còn nữa. Kiểm tra lại bản nháp rồi thử lại.",
            "The course or mentor in this draft no longer exists. Review the draft and try again.");

    public static string ClassConfigurationChanged(string language) =>
        Pick(language, "Thông tin khóa học, chương trình hoặc lịch mentor đã thay đổi. Kiểm tra lại bản nháp trước khi tạo lớp.",
            "The course, program or mentor availability has changed. Review the draft before creating the class.");

    public static string ScheduleOverlap(string language) =>
        Pick(language, "Mentor hoặc lớp vừa có buổi học trùng giờ. Kiểm tra lại lịch rồi thử lại.",
            "The mentor or class now has an overlapping session. Check the schedule and try again.");
}
