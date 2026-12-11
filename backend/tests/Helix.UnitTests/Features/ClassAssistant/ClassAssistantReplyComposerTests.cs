using Helix.Application.Contracts.Services;
using System.Reflection;
using System.Text.RegularExpressions;
using Helix.Application.Features.ClassAssistant.Drafts;
using Helix.Application.Features.ClassAssistant.DTOs;
using Helix.Application.Features.ClassAssistant.Replies;
using Helix.Domain.Enums;

namespace Helix.UnitTests.Features.ClassAssistant;

public class ClassAssistantReplyComposerTests
{
    private static readonly ResolvedDraftLabels NoLabels = new(null, null, null, null, null, new AssistantTimetable([], false));

    private static DraftEvaluation Evaluation(
        ClassAssistantDraft? draft = null, DraftField[]? missing = null, DraftIssue[]? issues = null,
        DraftChoice[]? choices = null, bool askMentor = false, bool canConfirm = false, int? preview = null,
        ResolvedDraftLabels? labels = null) => new(
        draft ?? ClassAssistantDraft.Empty, missing ?? [], issues ?? [], choices ?? [], askMentor, canConfirm, preview,
        labels ?? NoLabels);

    private static ClassAssistantDraft FullDraft() => ClassAssistantDraft.Empty with
    {
        CourseId = 1,
        Name = "IELTS B1 - Lớp 01",
        NameIsTemplate = true,
        StartDate = new DateOnly(2026, 12, 1),
        EndDate = new DateOnly(2027, 2, 28),
        Slots =
        [
            new DraftSlot(DayOfWeek.Monday, new TimeOnly(19, 0), new TimeOnly(21, 0), null),
            new DraftSlot(DayOfWeek.Wednesday, new TimeOnly(19, 0), new TimeOnly(21, 0), null),
            new DraftSlot(DayOfWeek.Friday, new TimeOnly(19, 0), new TimeOnly(21, 0), null)
        ]
    };

    [Fact]
    public void Compose_WithMissingCourseAndDates_FocusesOnCourseFirstWithoutDumpingNumberedList()
    {
        var evaluation = Evaluation(missing: [DraftField.Course, DraftField.Dates],
            labels: NoLabels with
            {
                TotalOpenCoursesCount = 2,
                ProgramStart = new DateOnly(2026, 9, 1),
                ProgramEnd = new DateOnly(2027, 12, 31)
            });

        var reply = ClassAssistantReplyComposer.Compose(evaluation, AssistantIntent.ProvideInfo, "vi");

        Assert.Contains("khóa học nào", reply.Text);
        Assert.DoesNotContain("Còn thiếu:", reply.Text);
        Assert.DoesNotContain("Học từ ngày nào đến ngày nào?", reply.Text);
        Assert.DoesNotContain("1.", reply.Text);
    }

    [Fact]
    public void Compose_WhenComplete_ShowsSessionCountAndCreateHint()
    {
        var draft = FullDraft() with { MentorId = 7 };
        var evaluation = Evaluation(draft, canConfirm: true, preview: 38,
            labels: NoLabels with { CourseName = "IELTS B1", ProgramName = "Hope 2026", MentorName = "Lan Nguyễn" });

        var reply = ClassAssistantReplyComposer.Compose(evaluation, AssistantIntent.ProvideInfo, "vi");

        Assert.Contains("sẽ sinh 38 buổi học", reply.Text);
        Assert.Contains("Bấm nút Tạo lớp để xác nhận.", reply.Text);
        Assert.True(reply.Payload.CanConfirm);
    }

    [Fact]
    public void Compose_WhenMentorDeferred_SaysNoSessionsYet()
    {
        var evaluation = Evaluation(FullDraft() with { MentorDeferred = true }, canConfirm: true, preview: 38);

        var reply = ClassAssistantReplyComposer.Compose(evaluation, AssistantIntent.ProvideInfo, "vi");

        Assert.Contains("chưa sinh buổi học vì chưa có mentor", reply.Text);
        Assert.DoesNotContain("sẽ sinh 38", reply.Text);
    }

    [Fact]
    public void Compose_WhenIntentConfirmButIncomplete_DoesNotClaimReady()
    {
        var evaluation = Evaluation(missing: [DraftField.Schedule]);

        var reply = ClassAssistantReplyComposer.Compose(evaluation, AssistantIntent.Confirm, "vi");

        Assert.Contains("Bản nháp chưa đủ để tạo lớp.", reply.Text);
        Assert.Contains("Lớp học vào những thứ nào", reply.Text);
        Assert.DoesNotContain("Bản nháp lớp đã đủ", reply.Text);
    }

    [Fact]
    public void Compose_InEnglish_UsesEnglishCopy()
    {
        var reply = ClassAssistantReplyComposer.Compose(
            Evaluation(missing: [DraftField.Course], labels: NoLabels with { TotalOpenCoursesCount = 2 }),
            AssistantIntent.ProvideInfo, "en");

        Assert.DoesNotMatch("[\u00C0-\u1EF9]", reply.Text);
        Assert.Contains("course", reply.Text, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public void Compose_WhenAskingMentor_ListsMentorQuestion()
    {
        var evaluation = Evaluation(FullDraft(), askMentor: true,
            choices: [new DraftChoice("mentor", "5", "Lan Nguyễn"), new DraftChoice("mentorLater", "", "Để sau")]);

        var reply = ClassAssistantReplyComposer.Compose(evaluation, AssistantIntent.ProvideInfo, "vi");

        Assert.Contains("mentor", reply.Text, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("Để sau", reply.Text);
        Assert.True(reply.Payload.AskMentor);
    }

    [Fact]
    public void Compose_WithIssues_WritesLocalizedBlockingDetailsWithoutDebugPrefix()
    {
        var evaluation = Evaluation(issues:
        [
            new DraftIssue(DraftIssueCodes.EndBeforeStart, new Dictionary<string, string>(), true),
            new DraftIssue(DraftIssueCodes.CapacityOutOfRange, new Dictionary<string, string>(), true)
        ]);

        var reply = ClassAssistantReplyComposer.Compose(evaluation, AssistantIntent.ProvideInfo, "vi");

        Assert.Contains("Ngày kết thúc không được trước ngày bắt đầu.", reply.Text);
        Assert.Contains("Sĩ số phải từ 1", reply.Text);
        Assert.DoesNotContain("Lưu ý:", reply.Text);
    }

    [Fact]
    public void ToPayload_ExposesDraftWithDefaultCapacityAndLabels()
    {
        var evaluation = Evaluation(FullDraft() with { Slots = [new DraftSlot(DayOfWeek.Monday, null, null, null)] },
            labels: NoLabels with { CourseName = "IELTS B1", ProgramName = "Hope 2026" }, preview: null);

        var payload = ClassAssistantReplyComposer.ToPayload(evaluation, "vi");

        Assert.Equal(30, payload.Draft.Capacity);
        Assert.Equal("IELTS B1", payload.Draft.CourseName);
        var slot = Assert.Single(payload.Draft.Slots);
        Assert.Null(slot.Start);
    }

    [Fact]
    public void ToPayload_ListsPlannedSessionsInDateOrderWhenDatesAndSlotsAreComplete()
    {
        var draft = FullDraft() with { StartDate = new DateOnly(2026, 12, 7), EndDate = new DateOnly(2026, 12, 13) };
        var evaluation = Evaluation(draft, canConfirm: true, preview: 3);

        var payload = ClassAssistantReplyComposer.ToPayload(evaluation, "vi");

        Assert.Equal(3, payload.Draft.SessionsPreviewCount);
        Assert.NotNull(payload.Draft.SessionsPreview);
        Assert.Equal(
            [new DateOnly(2026, 12, 7), new DateOnly(2026, 12, 9), new DateOnly(2026, 12, 11)],
            payload.Draft.SessionsPreview.Select(s => s.Date));
        Assert.All(payload.Draft.SessionsPreview, s =>
        {
            Assert.Equal(new TimeOnly(19, 0), s.Start);
            Assert.Equal(new TimeOnly(21, 0), s.End);
        });
    }

    [Fact]
    public void ToPayload_CapsTheSessionsListButKeepsTheFullCount()
    {
        var draft = FullDraft() with { StartDate = new DateOnly(2026, 12, 1), EndDate = new DateOnly(2027, 12, 31) };
        var total = ClassAssistantSchedule.CountSessions(draft.StartDate!.Value, draft.EndDate!.Value,
            draft.Slots!.Select(s => (s.Day, s.Start!.Value)));
        Assert.True(total > 60);

        var payload = ClassAssistantReplyComposer.ToPayload(Evaluation(draft, canConfirm: true, preview: total), "en");

        Assert.Equal(total, payload.Draft.SessionsPreviewCount);
        Assert.NotNull(payload.Draft.SessionsPreview);
        Assert.Equal(60, payload.Draft.SessionsPreview.Count);
        Assert.Equal(payload.Draft.SessionsPreview.OrderBy(s => s.Date).ThenBy(s => s.Start), payload.Draft.SessionsPreview);
    }

    [Fact]
    public void ToPayload_HasNoSessionsListWhenTheScheduleIsIncomplete()
    {
        var noEnd = FullDraft() with { Slots = [new DraftSlot(DayOfWeek.Monday, new TimeOnly(19, 0), null, null)] };
        var noDates = FullDraft() with { StartDate = null };

        Assert.Null(ClassAssistantReplyComposer.ToPayload(Evaluation(noEnd, preview: null), "vi").Draft.SessionsPreview);
        Assert.Null(ClassAssistantReplyComposer.ToPayload(Evaluation(noDates, preview: null), "vi").Draft.SessionsPreview);
        Assert.Null(ClassAssistantReplyComposer.ToPayload(Evaluation(FullDraft(), preview: null), "vi").Draft.SessionsPreview);
    }

    [Theory]
    [InlineData("vi")]
    [InlineData("en")]
    public void ToPayload_WritesNoticesInRequestLanguage(string language)
    {
        var blocking = new DraftIssue(DraftIssueCodes.ProgramDatesMissing, new Dictionary<string, string> { ["program"] = "Hope 2026" }, true);
        var warning = new DraftIssue(DraftIssueCodes.DuplicateClassName, new Dictionary<string, string> { ["name"] = "B1 - Lớp 01" }, false);
        var evaluation = Evaluation(issues: [blocking, warning]);

        var payload = ClassAssistantReplyComposer.ToPayload(evaluation, language);

        var notices = payload.Notices!;
        Assert.Equal(2, notices.Count);
        Assert.Equal(ClassAssistantReplyComposer.IssueText(blocking, language), notices[0].Text);
        Assert.True(notices[0].Blocking);
        Assert.Equal(DraftIssueCodes.ProgramDatesMissing, notices[0].Code);
        Assert.Contains("Hope 2026", notices[0].Text);
        Assert.Equal(ClassAssistantReplyComposer.IssueText(warning, language), notices[1].Text);
        Assert.False(notices[1].Blocking);
        Assert.Equal(DraftIssueCodes.DuplicateClassName, notices[1].Code);
    }

    private static DraftEvaluation ProgramEvaluation(DraftField[]? missing = null, bool canConfirm = false,
        ProgramDraftDto? program = null) => new(
        ClassAssistantDraft.Empty with { Target = DraftTarget.Program }, missing ?? [], [], [], false, canConfirm, null,
        ResolvedDraftLabels.None, DraftTarget.Program, program ?? new ProgramDraftDto(null, null, null, null, null));

    private static DraftEvaluation CourseEvaluation(DraftField[]? missing = null, bool canConfirm = false,
        CourseDraftDto? course = null, DraftChoice[]? choices = null) => new(
        ClassAssistantDraft.Empty with { Target = DraftTarget.Course }, missing ?? [], [], choices ?? [], false, canConfirm, null,
        ResolvedDraftLabels.None, DraftTarget.Course, null, course ?? new CourseDraftDto(null, null, null, null, null, null));

    [Theory]
    [InlineData("vi", "Thời gian chương trình")]
    [InlineData("en", "Program period")]
    public void Compose_ForProgramDraftMissingDates_AsksForDatesInRequestLanguage(string language, string expected)
    {
        var evaluation = ProgramEvaluation(missing: [DraftField.ProgramDates],
            program: new ProgramDraftDto("Hope 2027", null, null, null, null));

        var reply = ClassAssistantReplyComposer.Compose(evaluation, AssistantIntent.ProvideInfo, language);

        Assert.Contains(expected, reply.Text);
        Assert.Contains("Hope 2027", reply.Text);
        Assert.Equal(DraftTarget.Program, reply.Payload.Target);
        if (language == "en") Assert.DoesNotMatch("[\u00C0-\u1EF9]", reply.Text);
    }

    [Fact]
    public void Compose_ForCourseDraftMissingLevel_AsksLevel()
    {
        var vi = ClassAssistantReplyComposer.Compose(CourseEvaluation(missing: [DraftField.CourseLevel]),
            AssistantIntent.ProvideInfo, "vi");
        var en = ClassAssistantReplyComposer.Compose(CourseEvaluation(missing: [DraftField.CourseLevel]),
            AssistantIntent.ProvideInfo, "en");

        Assert.Contains("Khóa này trình độ nào?", vi.Text);
        Assert.Contains("Which level is this course?", en.Text);
    }

    [Fact]
    public void Compose_ForCourseDraftMissingProgram_AsksProgram()
    {
        var vi = ClassAssistantReplyComposer.Compose(CourseEvaluation(missing: [DraftField.CourseProgram]),
            AssistantIntent.ProvideInfo, "vi");
        var en = ClassAssistantReplyComposer.Compose(CourseEvaluation(missing: [DraftField.CourseProgram]),
            AssistantIntent.ProvideInfo, "en");

        Assert.Contains("Khóa này thuộc chương trình nào?", vi.Text);
        Assert.Contains("Which program is this course in?", en.Text);
    }

    [Fact]
    public void Compose_ForCompleteProgramAndCourseDrafts_RemindsTheRightButton()
    {
        var program = ClassAssistantReplyComposer.Compose(ProgramEvaluation(canConfirm: true), AssistantIntent.ProvideInfo, "vi");
        var course = ClassAssistantReplyComposer.Compose(CourseEvaluation(canConfirm: true), AssistantIntent.ProvideInfo, "en");

        Assert.Contains("Bấm nút Tạo chương trình để xác nhận.", program.Text);
        Assert.Contains("Press Create course to confirm.", course.Text);
    }

    [Fact]
    public void Compose_WhenConfirmButDraftNotReady_SaysWhichThingIsNotReady()
    {
        var program = ClassAssistantReplyComposer.Compose(ProgramEvaluation(), AssistantIntent.Confirm, "vi");
        var course = ClassAssistantReplyComposer.Compose(CourseEvaluation(), AssistantIntent.Confirm, "en");

        Assert.Contains("Bản nháp chưa đủ để tạo chương trình.", program.Text);
        Assert.Contains("The draft is not ready to create a course yet.", course.Text);
    }

    public static TheoryData<string> NewIssueCodes => new()
    {
        DraftIssueCodes.ProgramNameTooLong, DraftIssueCodes.ProgramEndBeforeStart, DraftIssueCodes.ProgramDescriptionTooLong,
        DraftIssueCodes.HopeSchoolLinkTooLong, DraftIssueCodes.DuplicateProgramName, DraftIssueCodes.ProgramNotFound,
        DraftIssueCodes.ProgramAmbiguous, DraftIssueCodes.ProgramClosed, DraftIssueCodes.CourseNameTooLong,
        DraftIssueCodes.CourseGoalTooLong, DraftIssueCodes.CourseDescriptionTooLong, DraftIssueCodes.DuplicateCourseName,
        DraftIssueCodes.CourseLevelUnclear
    };

    [Theory]
    [MemberData(nameof(NewIssueCodes))]
    public void IssueText_ForEveryNewCode_UsesOnlyTheRequestLanguage(string code)
    {
        var issue = new DraftIssue(code, new Dictionary<string, string> { ["name"] = "Hope", ["text"] = "hope", ["max"] = "200" }, true);

        var vi = ClassAssistantReplyComposer.IssueText(issue, "vi");
        var en = ClassAssistantReplyComposer.IssueText(issue, "en");

        Assert.NotEqual(code, vi);
        Assert.NotEqual(code, en);
        Assert.False(string.IsNullOrWhiteSpace(vi));
        Assert.DoesNotMatch("[\u00C0-\u1EF9]", en);
        Assert.Matches("[\u00C0-\u1EF9]", vi);
    }

    [Fact]
    public void MissingText_ForEveryNewField_HasBothLanguages()
    {
        var fields = new[] { DraftField.ProgramName, DraftField.ProgramDates, DraftField.CourseProgram, DraftField.CourseName, DraftField.CourseLevel };

        var en = ClassAssistantReplyComposer.MissingText(fields, "en");

        Assert.DoesNotMatch("[\u00C0-\u1EF9]", en);
        Assert.Contains("Course level", en);
        Assert.Contains("Trình độ", ClassAssistantReplyComposer.MissingText(fields, "vi"));
    }

    [Fact]
    public void ProgramCreated_UsesExactCopy()
    {
        Assert.Equal("Đã tạo chương trình Hope 2027. Bạn có muốn tạo khóa học cho chương trình này không?",
            ClassAssistantReplyComposer.ProgramCreated("Hope 2027", "vi"));
        Assert.Equal("Created program Hope 2027. Do you want to create a course in this program?",
            ClassAssistantReplyComposer.ProgramCreated("Hope 2027", "en"));
    }

    [Fact]
    public void CourseCreated_UsesExactCopy()
    {
        Assert.Equal("Đã tạo khóa AI nhập môn. Bạn có muốn tiếp tục tạo lớp cho khóa này không?",
            ClassAssistantReplyComposer.CourseCreated("AI nhập môn", "vi"));
        Assert.Equal("Created course AI Basics. Do you want to continue with a class for this course?",
            ClassAssistantReplyComposer.CourseCreated("AI Basics", "en"));
    }

    [Fact]
    public void AlreadyCreated_UsesExactCopyForProgramAndCourse()
    {
        Assert.Equal("Cuộc trò chuyện này đã tạo một chương trình. Bấm + Mới để tạo chương trình khác.",
            ClassAssistantReplyComposer.AlreadyCreated(DraftTarget.Program, "vi"));
        Assert.Equal("This conversation already created a program. Press + New to create another.",
            ClassAssistantReplyComposer.AlreadyCreated(DraftTarget.Program, "en"));
        Assert.Equal("Cuộc trò chuyện này đã tạo một khóa học. Bấm + Mới để tạo khóa học khác.",
            ClassAssistantReplyComposer.AlreadyCreated(DraftTarget.Course, "vi"));
        Assert.Equal("This conversation already created a course. Press + New to create another.",
            ClassAssistantReplyComposer.AlreadyCreated(DraftTarget.Course, "en"));
    }

    [Fact]
    public void FixedCopy_FinishedWrongStepAndContinueChoices_AreExact()
    {
        Assert.Equal("Đã kết thúc. Bấm + Mới nếu muốn tạo thêm.", ClassAssistantReplyComposer.Finished("vi"));
        Assert.Equal("Done. Press + New to create something else.", ClassAssistantReplyComposer.Finished("en"));
        Assert.Equal("Bản nháp đã sang bước khác. Mở lại cuộc trò chuyện rồi thử lại.", ClassAssistantReplyComposer.WrongStep("vi"));
        Assert.Equal("The draft has moved to another step. Reopen the conversation and try again.", ClassAssistantReplyComposer.WrongStep("en"));
        var vi = ClassAssistantReplyComposer.ContinueChoices("vi");
        Assert.Equal([("continue", "Có"), ("finish", "Không")], vi.Select(c => (c.Field, c.Label)));
        Assert.Equal([("continue", "Yes"), ("finish", "No")], ClassAssistantReplyComposer.ContinueChoices("en").Select(c => (c.Field, c.Label)));
    }

    [Fact]
    public void AwaitingReminder_RepeatsTheQuestionOfTheNextStep()
    {
        Assert.Equal("Bạn có muốn tạo khóa học cho chương trình này không?",
            ClassAssistantReplyComposer.AwaitingReminder(DraftTarget.Course, "vi"));
        Assert.Equal("Do you want to continue with a class for this course?",
            ClassAssistantReplyComposer.AwaitingReminder(DraftTarget.Class, "en"));
    }

    [Fact]
    public void ToPayload_CarriesTargetProgramCourseAndAwaiting()
    {
        var evaluation = CourseEvaluation(course: new CourseDraftDto(3, "Hope", "AI", CourseLevel.Beginner, null, null)) with
        {
            Draft = ClassAssistantDraft.Empty with { Target = DraftTarget.Course, Awaiting = DraftTarget.Class }
        };

        var payload = ClassAssistantReplyComposer.ToPayload(evaluation, "vi");

        Assert.Equal(DraftTarget.Course, payload.Target);
        Assert.Equal("AI", payload.Course!.Name);
        Assert.Null(payload.Program);
        Assert.Equal(DraftTarget.Class, payload.Awaiting);
    }

    [Fact]
    public void AwaitingPayload_HasOnlyYesNoChoicesAndCannotConfirm()
    {
        var evaluation = ProgramEvaluation(canConfirm: true) with
        {
            Draft = ClassAssistantDraft.Empty with { Target = DraftTarget.Program, Awaiting = DraftTarget.Course },
            Issues = [new DraftIssue(DraftIssueCodes.DuplicateProgramName, new Dictionary<string, string>(), false)],
            Choices = [new DraftChoice("program", "1", "P")]
        };

        var payload = ClassAssistantReplyComposer.AwaitingPayload(evaluation, "vi");

        Assert.Equal(["continue", "finish"], payload.Choices.Select(c => c.Field));
        Assert.False(payload.CanConfirm);
        Assert.Empty(payload.Missing);
        Assert.Empty(payload.Issues);
        Assert.Null(payload.Notices);
        Assert.False(payload.AskMentor);
        Assert.Equal(DraftTarget.Course, payload.Awaiting);
    }

    [Fact]
    public void ClassCreated_FormatsNameAndCount() =>
        Assert.Equal("Đã tạo lớp IELTS B1 - Lớp 03 với 38 buổi học.",
            ClassAssistantReplyComposer.ClassCreated("IELTS B1 - Lớp 03", 38, false, "vi"));

    [Fact]
    public void ClassCreated_WithoutMentor_UsesNoSessionsCopy()
    {
        Assert.Equal("Đã tạo lớp A. Chưa sinh buổi học vì chưa có mentor.",
            ClassAssistantReplyComposer.ClassCreated("A", 0, true, "vi"));
        Assert.Equal("Created class A. No sessions yet because no mentor is assigned.",
            ClassAssistantReplyComposer.ClassCreated("A", 0, true, "en"));
    }

    [Fact]
    public void FixedCopy_MatchesAgreedWording()
    {
        Assert.Equal("Mình hỗ trợ tạo chương trình, khóa học, lớp học và tra cứu thông tin lớp, lịch dạy của mentor. Câu này mình chưa xử lý được, bạn thử lại hoặc diễn đạt khác nhé.", ClassAssistantReplyComposer.OffTopic("vi"));
        Assert.Equal("I can create programs, courses and classes, and look up classes and mentor schedules. I could not handle this message; please try again or rephrase it.", ClassAssistantReplyComposer.OffTopic("en"));
        Assert.Equal("Mình chưa trả lời được câu này, bạn hỏi lại giúp mình nhé.", ClassAssistantReplyComposer.LookupUnanswered("vi"));
        Assert.Equal("I could not answer that; please ask again.", ClassAssistantReplyComposer.LookupUnanswered("en"));
        Assert.Equal("AI chưa trả lời được. Bạn thử lại, hoặc tạo thủ công.", ClassAssistantReplyComposer.AiUnavailable("vi"));
        Assert.Equal("The assistant could not answer. Try again, or create it manually.", ClassAssistantReplyComposer.AiUnavailable("en"));
        Assert.Equal("AI đang quá tải hoặc phản hồi chậm. Bạn thử lại sau ít phút, hoặc tạo thủ công.", ClassAssistantReplyComposer.AiTimedOut("vi"));
        Assert.Equal("The AI is busy or responding slowly. Try again in a few minutes, or create it manually.", ClassAssistantReplyComposer.AiTimedOut("en"));
        Assert.Equal(ClassAssistantReplyComposer.AiTimedOut("vi"), ClassAssistantReplyComposer.AiUnavailable("vi", AssistantErrorCodes.Timeout));
        Assert.Equal(ClassAssistantReplyComposer.AiUnavailable("vi"), ClassAssistantReplyComposer.AiUnavailable("vi", AssistantErrorCodes.Failed));
        Assert.Equal(ClassAssistantReplyComposer.AiUnavailable("en"), ClassAssistantReplyComposer.AiUnavailable("en", null));
        Assert.Equal("Trợ lý AI chưa được bật trên máy chủ này.", ClassAssistantReplyComposer.NotConfigured("vi"));
        Assert.Equal("The AI assistant is not enabled on this server.", ClassAssistantReplyComposer.NotConfigured("en"));
        Assert.Equal("Mentor hoặc lớp vừa có buổi học trùng giờ. Kiểm tra lại lịch rồi thử lại.", ClassAssistantReplyComposer.ScheduleOverlap("vi"));
        Assert.Equal("Khóa học hoặc mentor trong bản nháp không còn nữa. Kiểm tra lại bản nháp rồi thử lại.", ClassAssistantReplyComposer.DraftTargetMissing("vi"));
        Assert.Equal("The course or mentor in this draft no longer exists. Review the draft and try again.", ClassAssistantReplyComposer.DraftTargetMissing("en"));
        Assert.Equal("The mentor or class now has an overlapping session. Check the schedule and try again.", ClassAssistantReplyComposer.ScheduleOverlap("en"));
    }

    [Theory]
    [InlineData("vi")]
    [InlineData("en")]
    public void IssueText_CoversEveryDraftIssueCode(string language)
    {
        var codes = typeof(DraftIssueCodes).GetFields(BindingFlags.Public | BindingFlags.Static)
            .Where(f => f.IsLiteral).Select(f => (string)f.GetRawConstantValue()!).ToList();
        Assert.NotEmpty(codes);

        foreach (var code in codes)
        {
            var text = ClassAssistantReplyComposer.IssueText(new DraftIssue(code, new Dictionary<string, string>(), true), language);
            Assert.False(string.IsNullOrWhiteSpace(text), code);
        }
    }

    [Theory]
    [InlineData("end_not_after_start")]
    [InlineData("too_many_slots")]
    [InlineData("summary_too_long")]
    [InlineData("overlapping_slots")]
    [InlineData("invalid")]
    public void IssueText_ForEveryScheduleInvalidReason_UsesOnlyTheRequestLanguage(string reason)
    {
        var args = new Dictionary<string, string>
        {
            ["reason"] = reason, ["day"] = "Monday", ["start"] = "21:00", ["end"] = "19:00", ["max"] = "28",
            ["detail"] = "Có hai khung giờ bị trùng nhau trong cùng ngày T2 (the source sentence)."
        };
        var issue = new DraftIssue(DraftIssueCodes.ScheduleInvalid, args, true);

        var vi = ClassAssistantReplyComposer.IssueText(issue, "vi");
        var en = ClassAssistantReplyComposer.IssueText(issue, "en");

        Assert.False(string.IsNullOrWhiteSpace(vi));
        Assert.DoesNotContain("must", vi);
        Assert.DoesNotContain("Use at most", vi);
        Assert.DoesNotContain("Two slots", vi);
        Assert.DoesNotContain("source sentence", vi);
        Assert.DoesNotContain("source sentence", en);
        Assert.False(string.IsNullOrWhiteSpace(en));
        Assert.DoesNotMatch("Lịch|Giờ|\bca\b", en);
    }

    [Fact]
    public void IssueText_ForEndNotAfterStart_NamesTheDayInEachLanguage()
    {
        var args = new Dictionary<string, string> { ["reason"] = "end_not_after_start", ["day"] = "Monday", ["start"] = "21:00", ["end"] = "19:00" };
        var issue = new DraftIssue(DraftIssueCodes.ScheduleInvalid, args, true);

        Assert.Contains("T2", ClassAssistantReplyComposer.IssueText(issue, "vi"));
        Assert.Contains("Monday", ClassAssistantReplyComposer.IssueText(issue, "en"));
    }

    [Fact]
    public void IssueText_ForMentorConflict_UsesLocalizedTextNotEnglishDetail()
    {
        var args = new Dictionary<string, string>
        {
            ["mentor"] = "Lan Nguyễn",
            ["detail"] = "Mentor has an overlapping session on 02/12/2026."
        };

        var text = ClassAssistantReplyComposer.IssueText(new DraftIssue(DraftIssueCodes.MentorConflict, args, true), "vi");

        Assert.Contains("Lan Nguyễn", text);
        Assert.DoesNotContain("Mentor has", text);
    }
}
