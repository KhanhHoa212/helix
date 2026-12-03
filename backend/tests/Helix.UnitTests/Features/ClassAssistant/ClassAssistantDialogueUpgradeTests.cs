using System.Text.Json;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.ClassAssistant.Commands.SendMessage;
using Helix.Application.Features.ClassAssistant.Commands.UpdateDraft;
using Helix.Application.Features.ClassAssistant.Common;
using Helix.Application.Features.ClassAssistant.Drafts;
using Helix.Application.Features.ClassAssistant.DTOs;
using Helix.Application.Features.ClassAssistant.Prompts;
using Helix.Application.Features.ClassAssistant.Replies;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.ClassAssistant;

public class ClassAssistantDialogueUpgradeTests
{
    private static readonly DateTime FixedUtcNow = new(2026, 12, 1, 3, 0, 0, DateTimeKind.Utc);
    private static readonly DateOnly Dec1 = new(2026, 12, 1);
    private static readonly DateOnly Dec31 = new(2026, 12, 31);

    private static (Mock<IApplicationDbContext> Context, Mock<ICurrentUserService> User, Mock<IDateTimeService> Clock)
        CreateContext(
            List<Helix.Domain.Entities.Program>? programs = null,
            List<Course>? courses = null,
            List<Class>? classes = null,
            List<Session>? sessions = null,
            List<User>? users = null,
            List<TimetableConfiguration>? timetables = null,
            List<AssistantConversation>? conversations = null,
            List<AssistantMessage>? messages = null)
    {
        var context = new Mock<IApplicationDbContext>();
        context.Setup(c => c.Programs).Returns((programs ?? []).BuildMockDbSet().Object);
        context.Setup(c => c.Courses).Returns((courses ?? []).BuildMockDbSet().Object);
        context.Setup(c => c.Classes).Returns((classes ?? []).BuildMockDbSet().Object);
        context.Setup(c => c.Sessions).Returns((sessions ?? []).BuildMockDbSet().Object);
        context.Setup(c => c.Users).Returns((users ?? []).BuildMockDbSet().Object);
        context.Setup(c => c.TimetableConfigurations).Returns((timetables ??
        [
            new TimetableConfiguration
            {
                Id = 1,
                Slots = [new TimetableSlot(1, new TimeOnly(19, 0), new TimeOnly(21, 0))]
            }
        ]).BuildMockDbSet().Object);
        context.Setup(c => c.AssistantConversations).Returns((conversations ?? []).BuildMockDbSet().Object);
        context.Setup(c => c.AssistantMessages).Returns((messages ?? []).BuildMockDbSet().Object);
        context.Setup(c => c.AssistantTurnMetrics).Returns(new List<AssistantTurnMetric>().BuildMockDbSet().Object);
        context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);

        var currentUser = new Mock<ICurrentUserService>();
        currentUser.Setup(u => u.IsAuthenticated).Returns(true);
        currentUser.Setup(u => u.UserId).Returns("10");

        var clock = new Mock<IDateTimeService>();
        clock.Setup(c => c.UtcNow).Returns(FixedUtcNow);

        return (context, currentUser, clock);
    }

    private static Helix.Domain.Entities.Program MakeProgram(long id, string name, DateOnly? start = null, DateOnly? end = null) =>
        new()
        {
            Id = id,
            Name = name,
            Status = ProgramStatus.Active,
            StartDate = start ?? new DateOnly(2026, 11, 1),
            EndDate = end ?? new DateOnly(2027, 3, 31)
        };

    private static Course MakeCourse(long id, string name, Helix.Domain.Entities.Program program) =>
        new()
        {
            Id = id,
            ProgramId = program.Id,
            Program = program,
            Name = name,
            Level = CourseLevel.Beginner,
            Status = CourseStatus.Active
        };

    private static User MakeUser(long id, string fullName, UserRole role = UserRole.Mentor, UserStatus status = UserStatus.Active) =>
        new()
        {
            Id = id,
            FullName = fullName,
            Email = $"user{id}@helix.local",
            Role = role,
            Status = status
        };

    [Fact]
    public void Parse_InquiryWithProgramFilter_ReadsIntentTopicAndAllowedProgramId()
    {
        var json = """
            {
              "intent": "inquiry",
              "inquiryTopic": "courses",
              "programId": 5,
              "courseText": "AI",
              "nameDeferred": false,
              "mentorDeferred": false
            }
            """;

        var parsed = ClassAssistantPrompt.Parse(json, [1, 2], [5, 6]);

        Assert.NotNull(parsed);
        Assert.Equal(AssistantIntent.Inquiry, parsed.Intent);
        Assert.Equal(AssistantInquiryTopic.Courses, parsed.InquiryTopic);
        Assert.Equal(5, parsed.ProgramId);
        Assert.Equal("AI", parsed.CourseText);
    }

    [Fact]
    public void Parse_ProgramIdNotInAllowedList_ClearsProgramId()
    {
        var json = """
            {
              "intent": "provide_info",
              "programId": 999,
              "nameDeferred": false,
              "mentorDeferred": false
            }
            """;

        var parsed = ClassAssistantPrompt.Parse(json, [1], [5]);

        Assert.NotNull(parsed);
        Assert.Null(parsed.ProgramId);
    }

    [Fact]
    public void ResponseSchema_IncludesInquiryIntentTopicAndProgramIdInOrdering()
    {
        var json = JsonSerializer.Serialize(ClassAssistantPrompt.ResponseSchema);
        using var doc = JsonDocument.Parse(json);
        var root = doc.RootElement;
        var ordering = root.GetProperty("propertyOrdering").EnumerateArray().Select(e => e.GetString()).ToList();

        Assert.Contains("programId", ordering);
        Assert.Contains("inquiryTopic", ordering);
        Assert.True(ordering.IndexOf("courseDescription") < ordering.IndexOf("programId"));
        Assert.True(ordering.IndexOf("programId") < ordering.IndexOf("inquiryTopic"));

        var intents = root.GetProperty("properties").GetProperty("intent").GetProperty("enum")
            .EnumerateArray().Select(e => e.GetString()).ToList();
        Assert.Contains("inquiry", intents);
    }

    [Fact]
    public void Steps_BacktrackFromProgramToCourse_ClearsProgramDraftAndPreservesHeldClassFields()
    {
        var held = ClassAssistantDraft.Empty with
        {
            Target = DraftTarget.Program,
            NewProgramName = "AI Camp",
            ProgramStartDate = Dec1,
            ProgramEndDate = Dec31,
            NewCourseName = "AI Basics",
            MentorText = "cô Lan",
            Capacity = 24
        };

        var backToCourse = ClassAssistantSteps.ReturnToCourseSelection(held);

        Assert.Equal(DraftTarget.Course, backToCourse.Target);
        Assert.Null(backToCourse.NewProgramName);
        Assert.Null(backToCourse.ProgramStartDate);
        Assert.Equal("AI Basics", backToCourse.NewCourseName);
        Assert.Equal("cô Lan", backToCourse.MentorText);
        Assert.Equal(24, backToCourse.Capacity);

        var backToClass = ClassAssistantSteps.ReturnToExistingCourses(backToCourse);
        Assert.Equal(DraftTarget.Class, backToClass.Target);
        Assert.Null(backToClass.NewCourseName);
        Assert.Equal("cô Lan", backToClass.MentorText);
        Assert.Equal(24, backToClass.Capacity);
    }

    [Fact]
    public void Merge_ProgramIdChangedOnClassStep_ClearsBrowseProgramsAndOldCourseSelection()
    {
        var current = ClassAssistantDraft.Empty with { BrowsePrograms = true, CourseId = 12, CourseText = "AI" };
        var info = new AssistantInterpretation(
            AssistantIntent.ProvideInfo, null, null, null, false, null, null, null, null, false, null,
            ProgramId: 5);

        var merged = ClassAssistantDraftMerger.Merge(current, info);

        Assert.False(merged.BrowsePrograms);
        Assert.Null(merged.CourseId);
        Assert.Null(merged.CourseText);
        Assert.Equal(5, merged.ProgramId);

        var scopedInfo = new AssistantInterpretation(
            AssistantIntent.ProvideInfo, null, "AI", null, false, null, null, null, null, false, null,
            ProgramId: 5);
        var scoped = ClassAssistantDraftMerger.Merge(current, scopedInfo);
        Assert.Equal("AI", scoped.CourseText);
        Assert.Equal(5, scoped.ProgramId);
    }

    [Fact]
    public async Task EvaluateAsync_WithNoOpenCourses_OffersNewCourseAndNewProgram()
    {
        var program = MakeProgram(1, "Hope Spring");
        var (context, _, clock) = CreateContext(programs: [program], courses: []);
        var evaluator = new ClassAssistantDraftEvaluator(context.Object, clock.Object);

        var evaluation = await evaluator.EvaluateAsync(ClassAssistantDraft.Empty, "vi", CancellationToken.None);

        Assert.Contains(DraftField.Course, evaluation.Missing);
        Assert.Contains(evaluation.Issues, i => i.Code == DraftIssueCodes.NoOpenCourses && !i.Blocking);
        Assert.Contains(evaluation.Choices, c => c.Field == "newCourse");
        Assert.Contains(evaluation.Choices, c => c.Field == "newProgram");
    }

    [Fact]
    public async Task EvaluateAsync_WithCoursesFromMultipleProgramsAndNoHint_OffersBrowseProgramsAndNewCourse()
    {
        var p1 = MakeProgram(1, "Hope 2026");
        var p2 = MakeProgram(2, "STEM 2026");
        var c1 = MakeCourse(10, "IELTS B1", p1);
        var c2 = MakeCourse(11, "AI Basics", p2);
        var (context, _, clock) = CreateContext(programs: [p1, p2], courses: [c1, c2]);
        var evaluator = new ClassAssistantDraftEvaluator(context.Object, clock.Object);

        var evaluation = await evaluator.EvaluateAsync(ClassAssistantDraft.Empty, "vi", CancellationToken.None);

        Assert.Contains(evaluation.Choices, c => c.Field == "course");
        Assert.Contains(evaluation.Choices, c => c.Field == "browsePrograms");
        Assert.Contains(evaluation.Choices, c => c.Field == "newCourse");
    }

    [Fact]
    public async Task EvaluateAsync_WithProgramFilterHavingZeroCourses_FlagsNoCoursesInProgramAndOffersNewCourse()
    {
        var p1 = MakeProgram(1, "Empty Program");
        var p2 = MakeProgram(2, "Active Program");
        var c2 = MakeCourse(20, "English B1", p2);
        var (context, _, clock) = CreateContext(programs: [p1, p2], courses: [c2]);
        var evaluator = new ClassAssistantDraftEvaluator(context.Object, clock.Object);

        var draft = ClassAssistantDraft.Empty with { ProgramId = 1 };
        var evaluation = await evaluator.EvaluateAsync(draft, "en", CancellationToken.None);

        Assert.Contains(evaluation.Issues, i => i.Code == DraftIssueCodes.NoCoursesInProgram && !i.Blocking);
        Assert.Contains(evaluation.Choices, c => c.Field == "newCourse");
        Assert.Contains(evaluation.Choices, c => c.Field == "browsePrograms");
        Assert.Equal("Empty Program", evaluation.Labels.SelectedProgramName);
    }

    [Fact]
    public async Task EvaluateAsync_WithMissingCourseAndUniqueMentorText_ResolvesMentorEarly()
    {
        var p1 = MakeProgram(1, "Hope 2026");
        var c1 = MakeCourse(10, "AI Basics", p1);
        var mentor = MakeUser(77, "Nguyễn Thị Lan");
        var (context, _, clock) = CreateContext(programs: [p1], courses: [c1], users: [mentor]);
        var evaluator = new ClassAssistantDraftEvaluator(context.Object, clock.Object);

        var draft = ClassAssistantDraft.Empty with { MentorText = "cô Lan" };
        var evaluation = await evaluator.EvaluateAsync(draft, "vi", CancellationToken.None);

        Assert.Equal(77, evaluation.Draft.MentorId);
        Assert.Null(evaluation.Draft.MentorText);
        Assert.Equal("Nguyễn Thị Lan", evaluation.Labels.MentorName);
        Assert.Null(evaluation.Labels.PendingMentorText);
    }

    [Fact]
    public async Task EvaluateAsync_WithMissingCourseAndAmbiguousOrUnknownMentorText_HoldsPendingMentorWithoutFloodingChoices()
    {
        var p1 = MakeProgram(1, "Hope 2026");
        var c1 = MakeCourse(10, "AI Basics", p1);
        var m1 = MakeUser(77, "Nguyễn Thị Lan");
        var m2 = MakeUser(78, "Trần Ngọc Lan");
        var (context, _, clock) = CreateContext(programs: [p1], courses: [c1], users: [m1, m2]);
        var evaluator = new ClassAssistantDraftEvaluator(context.Object, clock.Object);

        var draft = ClassAssistantDraft.Empty with { MentorText = "cô Lan" };
        var evaluation = await evaluator.EvaluateAsync(draft, "vi", CancellationToken.None);

        Assert.Null(evaluation.Draft.MentorId);
        Assert.Equal("cô Lan", evaluation.Labels.PendingMentorText);
        Assert.DoesNotContain(evaluation.Issues, i => i.Code is DraftIssueCodes.MentorAmbiguous or DraftIssueCodes.MentorNotFound);
        Assert.DoesNotContain(evaluation.Choices, c => c.Field is "mentor" or "mentorLater");
    }

    [Fact]
    public async Task EvaluateAsync_WhenReadyWithUnknownMentorText_ReportsMentorNotFoundAndSuggestsMentors()
    {
        var p1 = MakeProgram(1, "Hope 2026");
        var c1 = MakeCourse(10, "AI Basics", p1);
        var m1 = MakeUser(77, "Trần Văn Minh");
        var (context, _, clock) = CreateContext(programs: [p1], courses: [c1], users: [m1]);
        var evaluator = new ClassAssistantDraftEvaluator(context.Object, clock.Object);

        var draft = ClassAssistantDraft.Empty with
        {
            CourseId = 10,
            StartDate = Dec1,
            EndDate = Dec31,
            Slots = [new DraftSlot(DayOfWeek.Monday, new TimeOnly(19, 0), new TimeOnly(21, 0), null)],
            MentorText = "cô Lan"
        };
        var evaluation = await evaluator.EvaluateAsync(draft, "vi", CancellationToken.None);

        Assert.Null(evaluation.Draft.MentorId);
        Assert.Equal("cô Lan", evaluation.Labels.PendingMentorText);
        Assert.Contains(evaluation.Issues, i => i.Code == DraftIssueCodes.MentorNotFound && i.Blocking);
        Assert.Contains(evaluation.Choices, c => c.Field == "mentor" && c.Label == "Trần Văn Minh");
        Assert.Contains(evaluation.Choices, c => c.Field == "mentorLater");
    }

    [Fact]
    public async Task EvaluateAsync_WithCourseTextAiBasic_SurfacesOnlyRelatedAiCoursesWithoutNotFoundError()
    {
        var p1 = MakeProgram(1, "Hope 2027");
        var p2 = MakeProgram(2, "Hope English 2026");
        var c1 = MakeCourse(10, "AI", p1);
        var c2 = MakeCourse(11, "Demo AI nhập môn", p1);
        var c3 = MakeCourse(12, "Academic Writing & Reading", p2);
        var c4 = MakeCourse(13, "Elementary English", p2);
        var (context, _, clock) = CreateContext(programs: [p1, p2], courses: [c1, c2, c3, c4]);
        var evaluator = new ClassAssistantDraftEvaluator(context.Object, clock.Object);

        var draft = ClassAssistantDraft.Empty with
        {
            Name = "AI cơ bản",
            NameIsTemplate = false,
            CourseText = "AI cơ bản",
            Slots = [new DraftSlot(DayOfWeek.Monday, new TimeOnly(19, 0), new TimeOnly(21, 0), null)],
            MentorText = "cô Lan"
        };
        var evaluation = await evaluator.EvaluateAsync(draft, "vi", CancellationToken.None);

        Assert.True(evaluation.Labels.HasRelatedCourseMatches);
        Assert.DoesNotContain(evaluation.Issues, i => i.Code == DraftIssueCodes.CourseNotFound);
        Assert.Equal(["10", "11"], evaluation.Choices.Where(c => c.Field == "course").Select(c => c.Value));
        Assert.Equal("AI cơ bản", evaluation.Draft.Name);
        Assert.Contains(evaluation.Choices, c => c.Field == "browsePrograms");
        var newCourse = Assert.Single(evaluation.Choices, c => c.Field == "newCourse");
        Assert.Equal("Tạo khóa học mới", newCourse.Label);
        Assert.DoesNotContain(evaluation.Choices, c => c.Field is "mentor" or "mentorLater" or "slot");

        var reply = ClassAssistantReplyComposer.Compose(evaluation, AssistantIntent.ProvideInfo, "vi");
        Assert.Contains("Lớp \"AI cơ bản\" bạn muốn xếp vào khóa học gợi ý nào bên dưới", reply.Text);
        Assert.DoesNotContain("Chưa có khóa đúng tên", reply.Text);
        Assert.DoesNotContain("Mình không tìm thấy mentor", reply.Text);
    }

    [Fact]
    public async Task EvaluateAsync_CourseDraftWithoutProgram_DoesNotShowLevelButtonsYet()
    {
        var p1 = MakeProgram(1, "Hope 2026");
        var (context, _, _) = CreateContext(programs: [p1], courses: []);
        var evaluator = new CourseDraftEvaluator(context.Object);

        var evaluation = await evaluator.EvaluateAsync(
            ClassAssistantDraft.Empty with { Target = DraftTarget.Course }, "vi", CancellationToken.None);

        Assert.Contains(evaluation.Choices, c => c.Field == "program");
        Assert.DoesNotContain(evaluation.Choices, c => c.Field == "level");
    }

    [Fact]
    public async Task UpdateDraftHandler_WhenCoursePickedWhileMissingDates_EmitsNextStepAssistantMessage()
    {
        var coordinator = MakeUser(10, "Coordinator", UserRole.Coordinator);
        var p1 = MakeProgram(1, "Hope 2027");
        var c1 = MakeCourse(10, "AI", p1);
        var initial = ClassAssistantDraft.Empty with
        {
            CourseText = "AI cơ bản",
            Name = "AI cơ bản",
            NameIsTemplate = false,
            Slots = [new DraftSlot(DayOfWeek.Monday, new TimeOnly(19, 0), new TimeOnly(21, 0), null)]
        };
        var conversation = new AssistantConversation
        {
            Id = 66,
            UserId = 10,
            Status = AssistantConversationStatus.Drafting,
            CurrentDraftJson = JsonSerializer.Serialize(initial, new JsonSerializerOptions(JsonSerializerDefaults.Web)),
            UpdatedAt = new DateTimeOffset(FixedUtcNow)
        };
        var (context, user, clock) = CreateContext(
            programs: [p1],
            courses: [c1],
            users: [coordinator],
            conversations: [conversation]);

        var handler = new UpdateClassAssistantDraftCommandHandler(context.Object, user.Object, clock.Object);
        var result = await handler.Handle(new UpdateClassAssistantDraftCommand(
            66,
            conversation.UpdatedAt,
            "vi",
            new ClassAssistantDraftEdit(10, null, null, null, null, null, null, null)),
            CancellationToken.None);

        Assert.NotNull(result.AssistantMessage);
        Assert.Contains("Lớp học từ ngày nào đến ngày nào?", result.AssistantMessage.Content);
        Assert.Equal("AI cơ bản", result.AssistantMessage.Payload!.Draft.Name);
    }

    [Fact]
    public void Compose_WithNoOpenCourses_WritesEmptyCoursesQuestionInsteadOfDefault()
    {
        var evaluation = new DraftEvaluation(
            ClassAssistantDraft.Empty,
            [DraftField.Course, DraftField.Schedule, DraftField.Dates],
            [new DraftIssue(DraftIssueCodes.NoOpenCourses, new Dictionary<string, string>(), false)],
            [AssistantDraftParts.NewProgramChoice(null, "vi")],
            AskMentor: false,
            CanConfirm: false,
            SessionsPreviewCount: null,
            new ResolvedDraftLabels(null, null, null, null, null, new AssistantTimetable([], false), TotalOpenCoursesCount: 0));

        var reply = ClassAssistantReplyComposer.Compose(evaluation, AssistantIntent.ProvideInfo, "vi");

        Assert.Contains("chưa có khóa mở nào", reply.Text);
    }

    [Fact]
    public void ComposeInquiry_MentorsTopic_ListsMatchingNamesOnlyAndMentionsConflictNote()
    {
        var evaluation = new DraftEvaluation(
            ClassAssistantDraft.Empty,
            [],
            [],
            [],
            false,
            false,
            null,
            ResolvedDraftLabels.None);
        var interpretation = new AssistantInterpretation(
            AssistantIntent.Inquiry, null, null, null, false, null, null, null, "cô Lan", false, null,
            InquiryTopic: AssistantInquiryTopic.Mentors);
        var mentors = new ClassAssistantDraftEvaluator.MentorInfo[]
        {
            new(1, "Nguyễn Thị Lan"),
            new(2, "Phạm Minh")
        };

        var reply = ClassAssistantReplyComposer.ComposeInquiry(evaluation, interpretation, [], [], mentors, "en");

        Assert.Contains("Nguyễn Thị Lan", reply.Text);
        Assert.DoesNotContain("Phạm Minh", reply.Text);
        Assert.Contains("schedule conflicts", reply.Text);
        Assert.Contains(reply.Payload.Choices, c => c.Field == "mentor" && c.Value == "1");
    }

    [Fact]
    public async Task SendMessageHandler_WhenInquiryWhileAwaiting_AnswersAndKeepsAwaiting()
    {
        var coordinator = MakeUser(10, "Coordinator", UserRole.Coordinator);
        var program = MakeProgram(5, "Hope 2027");
        var course = MakeCourse(11, "English Starter", program);
        var awaitingDraft = ClassAssistantDraft.Empty with { ProgramId = 5, ProgramCreated = true, Awaiting = DraftTarget.Course };
        var conversation = new AssistantConversation
        {
            Id = 40,
            UserId = 10,
            Status = AssistantConversationStatus.Drafting,
            CurrentDraftJson = JsonSerializer.Serialize(awaitingDraft, new JsonSerializerOptions(JsonSerializerDefaults.Web)),
            UpdatedAt = new DateTimeOffset(FixedUtcNow)
        };

        var (context, user, clock) = CreateContext(
            programs: [program],
            courses: [course],
            users: [coordinator],
            conversations: [conversation]);

        var interpreter = new Mock<IClassAssistantInterpreter>();
        interpreter.Setup(i => i.IsConfigured).Returns(true);
        interpreter.Setup(i => i.InterpretAsync(It.IsAny<AssistantInterpretationRequest>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new AssistantInterpretationResult(
                new AssistantInterpretation(AssistantIntent.Inquiry, null, null, null, false, null, null, null, null, false, null,
                    InquiryTopic: AssistantInquiryTopic.Courses),
                "gemini-test", 10, 10, 50, null));

        var handler = new SendClassAssistantMessageCommandHandler(context.Object, user.Object, interpreter.Object, clock.Object);
        var turn = await handler.Handle(new SendClassAssistantMessageCommand(40, Guid.NewGuid(), "có những khóa nào?", "vi"), CancellationToken.None);

        Assert.Contains("English Starter", turn.AssistantMessage.Content);
        Assert.Contains("Bạn có muốn tạo khóa học", turn.AssistantMessage.Content);
        Assert.NotNull(turn.AssistantMessage.Payload);
        Assert.Equal(DraftTarget.Course, turn.AssistantMessage.Payload.Awaiting);
        Assert.Equal(new[] { "continue", "finish" }, turn.AssistantMessage.Payload.Choices.Select(c => c.Field).ToArray());
    }

    [Fact]
    public async Task UpdateDraftHandler_BrowseProgramsAndBackToStep_UpdatesDraftAndSendsAssistantReply()
    {
        var coordinator = MakeUser(10, "Coordinator", UserRole.Coordinator);
        var p1 = MakeProgram(1, "Hope 2026");
        var p2 = MakeProgram(2, "STEM 2026");
        var c1 = MakeCourse(10, "AI Basics", p1);
        var initial = ClassAssistantDraft.Empty with { Name = "Lớp AI", NameIsTemplate = false, Capacity = 18 };
        var conversation = new AssistantConversation
        {
            Id = 55,
            UserId = 10,
            Status = AssistantConversationStatus.Drafting,
            CurrentDraftJson = JsonSerializer.Serialize(initial, new JsonSerializerOptions(JsonSerializerDefaults.Web)),
            UpdatedAt = new DateTimeOffset(FixedUtcNow)
        };

        var (context, user, clock) = CreateContext(
            programs: [p1, p2],
            courses: [c1],
            users: [coordinator],
            conversations: [conversation]);

        var handler = new UpdateClassAssistantDraftCommandHandler(context.Object, user.Object, clock.Object);

        var browseResult = await handler.Handle(new UpdateClassAssistantDraftCommand(
            55,
            conversation.UpdatedAt,
            "vi",
            new ClassAssistantDraftEdit(null, null, null, null, null, null, null, null, BrowsePrograms: true)),
            CancellationToken.None);

        Assert.NotNull(browseResult.EditMessage);
        Assert.NotNull(browseResult.AssistantMessage);
        Assert.Contains("thuộc chương trình nào", browseResult.AssistantMessage.Content);

        var startNewCourseResult = await handler.Handle(new UpdateClassAssistantDraftCommand(
            55,
            browseResult.Version,
            "vi",
            new ClassAssistantDraftEdit(null, null, null, null, null, null, null, null, CreateCourse: "")),
            CancellationToken.None);

        Assert.NotNull(startNewCourseResult.AssistantMessage);
        Assert.Equal(DraftTarget.Course, startNewCourseResult.AssistantMessage.Payload!.Target);
        Assert.Contains(startNewCourseResult.AssistantMessage.Payload.Choices, c => c.Field == "backToStep" && c.Value == "class");

        var backtrackResult = await handler.Handle(new UpdateClassAssistantDraftCommand(
            55,
            startNewCourseResult.Version,
            "vi",
            new ClassAssistantDraftEdit(null, null, null, null, null, null, null, null, BackToStep: "class")),
            CancellationToken.None);

        Assert.NotNull(backtrackResult.AssistantMessage);
        Assert.Equal(DraftTarget.Class, backtrackResult.AssistantMessage.Payload!.Target);
        Assert.Equal("Lớp AI", backtrackResult.AssistantMessage.Payload.Draft.Name);
        Assert.Equal(18, backtrackResult.AssistantMessage.Payload.Draft.Capacity);
    }

    [Fact]
    public async Task EvaluateAsync_BundleNewProgramCourseAndClass_AsksOneStageAtATimeAndValidatesAcrossBundle()
    {
        var (context, _, clock) = CreateContext(programs: [], courses: []);
        var startDraft = ClassAssistantSteps.StartNewProgram(
            ClassAssistantDraft.Empty with
            {
                Name = "Lớp AI 01",
                NameIsTemplate = false,
                Slots = [new DraftSlot(DayOfWeek.Monday, new TimeOnly(19, 0), new TimeOnly(21, 0), null)],
                MentorDeferred = true
            },
            null);

        // Stage 1: Program incomplete -> focuses strictly on Program.
        var s1 = await AssistantDraftEvaluation.EvaluateAsync(context.Object, clock.Object, startDraft, "vi", CancellationToken.None);
        Assert.Equal(DraftTarget.Program, s1.Target);
        Assert.Contains(DraftField.ProgramName, s1.Missing);
        Assert.False(s1.CanConfirm);

        // Stage 1 complete -> auto advances to Stage 2 (Course).
        var withProgram = s1.Draft with
        {
            NewProgramName = "Hope AI 2027",
            ProgramStartDate = new DateOnly(2027, 1, 1),
            ProgramEndDate = new DateOnly(2027, 6, 30)
        };
        var s2 = await AssistantDraftEvaluation.EvaluateAsync(context.Object, clock.Object, withProgram, "vi", CancellationToken.None);
        Assert.Equal(DraftTarget.Course, s2.Target);
        Assert.Contains(DraftField.CourseName, s2.Missing);
        Assert.Contains(DraftField.CourseLevel, s2.Missing);

        // Stage 2 complete -> auto advances to Stage 3 (Class) and checks Class dates against new Program dates.
        var withCourseBadDates = s2.Draft with
        {
            NewCourseName = "AI Starter",
            CourseLevel = CourseLevel.Beginner,
            StartDate = new DateOnly(2027, 1, 4),
            EndDate = new DateOnly(2027, 8, 1) // past new ProgramEndDate 2027-06-30!
        };
        var s3Bad = await AssistantDraftEvaluation.EvaluateAsync(context.Object, clock.Object, withCourseBadDates, "vi", CancellationToken.None);
        Assert.Equal(DraftTarget.Class, s3Bad.Target);
        Assert.Contains(s3Bad.Issues, i => i.Code == DraftIssueCodes.DatesOutsideProgram && i.Blocking);
        Assert.False(s3Bad.CanConfirm);

        // Valid class dates inside new Program -> CanConfirm with exact preview & bundle flags.
        var validBundle = s3Bad.Draft with { EndDate = new DateOnly(2027, 3, 29) };
        var s3Ok = await AssistantDraftEvaluation.EvaluateAsync(context.Object, clock.Object, validBundle, "vi", CancellationToken.None);
        Assert.Equal(DraftTarget.Class, s3Ok.Target);
        Assert.True(s3Ok.CanConfirm);
        Assert.True(s3Ok.SessionsPreviewCount > 0);
        Assert.NotNull(s3Ok.Program);
        Assert.NotNull(s3Ok.Course);
        Assert.Equal("Hope AI 2027", s3Ok.Program.Name);
        Assert.Equal("AI Starter", s3Ok.Course.Name);

        var reply = ClassAssistantReplyComposer.Compose(s3Ok, AssistantIntent.ProvideInfo, "vi");
        Assert.True(reply.Payload.IsBundle);
        Assert.True(reply.Payload.CreatingProgram);
        Assert.True(reply.Payload.CreatingCourse);
        Assert.Contains("bảng tổng hợp", reply.Text);
    }

    [Fact]
    public async Task UpdateDraftHandler_UseExistingProgramMidBundle_KeepsCourseCreationActiveAndProceedsToClass()
    {
        var coordinator = MakeUser(10, "Coordinator", UserRole.Coordinator);
        var p1 = MakeProgram(1, "Hope 2027", new DateOnly(2027, 1, 1), new DateOnly(2027, 6, 30));
        var c1 = MakeCourse(10, "English", p1);
        var bundleDraft = ClassAssistantDraft.Empty with
        {
            Target = DraftTarget.Program,
            BundleToClass = true,
            CreatingProgram = true,
            CreatingCourse = true,
            NewCourseName = "AI Basics",
            Name = "AI 01",
            NameIsTemplate = false,
            Slots = [new DraftSlot(DayOfWeek.Monday, new TimeOnly(19, 0), new TimeOnly(21, 0), null)],
            StartDate = new DateOnly(2027, 1, 4),
            EndDate = new DateOnly(2027, 2, 1),
            MentorDeferred = true
        };
        var conversation = new AssistantConversation
        {
            Id = 77,
            UserId = 10,
            Status = AssistantConversationStatus.Drafting,
            CurrentDraftJson = JsonSerializer.Serialize(bundleDraft, new JsonSerializerOptions(JsonSerializerDefaults.Web)),
            UpdatedAt = new DateTimeOffset(FixedUtcNow)
        };
        var (context, user, clock) = CreateContext(programs: [p1], courses: [c1], users: [coordinator], conversations: [conversation]);

        var handler = new UpdateClassAssistantDraftCommandHandler(context.Object, user.Object, clock.Object);
        var useExistingProg = await handler.Handle(new UpdateClassAssistantDraftCommand(
            77, conversation.UpdatedAt, "vi",
            new ClassAssistantDraftEdit(null, null, null, null, null, null, null, null, UseExisting: "program:1")),
            CancellationToken.None);

        var mid = ClassAssistantConversations.ReadDraft(conversation);
        Assert.False(mid.CreatingProgram);
        Assert.True(mid.CreatingCourse);
        Assert.True(mid.BundleToClass);
        Assert.Equal(DraftTarget.Course, mid.Target);

        var pickLevel = await handler.Handle(new UpdateClassAssistantDraftCommand(
            77, useExistingProg.Version, "vi",
            new ClassAssistantDraftEdit(null, null, null, null, null, null, null, null, CourseLevel: CourseLevel.Beginner)),
            CancellationToken.None);

        Assert.NotNull(pickLevel.AssistantMessage);
        Assert.Equal(DraftTarget.Class, pickLevel.AssistantMessage.Payload!.Target);
        Assert.True(pickLevel.AssistantMessage.Payload.CanConfirm);
        Assert.False(pickLevel.AssistantMessage.Payload.CreatingProgram);
        Assert.True(pickLevel.AssistantMessage.Payload.CreatingCourse);
    }

    [Fact]
    public void Merge_BareDatesOnProgramStepMissingProgramDates_RoutesToProgramDatesWithoutTouchingHeldClassDates()
    {
        var heldClassStart = new DateOnly(2027, 2, 1);
        var heldClassEnd = new DateOnly(2027, 4, 1);
        var current = ClassAssistantDraft.Empty with
        {
            Target = DraftTarget.Program,
            BundleToClass = true,
            CreatingProgram = true,
            CreatingCourse = true,
            NewProgramName = "Fa26",
            StartDate = heldClassStart,
            EndDate = heldClassEnd
        };
        var interpreted = new AssistantInterpretation(
            AssistantIntent.ProvideInfo, null, null, null, false,
            new DateOnly(2026, 12, 2), new DateOnly(2027, 1, 2),
            null, null, false, null);

        var merged = ClassAssistantDraftMerger.Merge(current, interpreted);

        Assert.Equal(new DateOnly(2026, 12, 2), merged.ProgramStartDate);
        Assert.Equal(new DateOnly(2027, 1, 2), merged.ProgramEndDate);
        Assert.Equal(heldClassStart, merged.StartDate);
        Assert.Equal(heldClassEnd, merged.EndDate);
    }

    [Fact]
    public void Merge_CourseTextWhileCreatingCourseWithoutName_RescuesIntoNewCourseName()
    {
        var current = ClassAssistantDraft.Empty with
        {
            Target = DraftTarget.Course,
            BundleToClass = true,
            CreatingCourse = true,
            ProgramId = 1,
            CourseLevel = CourseLevel.Intermediate
        };
        var interpreted = new AssistantInterpretation(
            AssistantIntent.ProvideInfo, null, "ABCD", null, false, null, null, null, null, false, null);

        var merged = ClassAssistantDraftMerger.Merge(current, interpreted);

        Assert.Equal("ABCD", merged.NewCourseName);
        Assert.Null(merged.CourseText);
    }

    [Fact]
    public async Task EvaluateAsync_WhenDatesOutsideProgram_OffersQuickShiftDateChoices()
    {
        var p1 = MakeProgram(1, "Hope 2027", new DateOnly(2027, 1, 1), new DateOnly(2027, 6, 30));
        var c1 = MakeCourse(10, "AI", p1);
        var (context, _, clock) = CreateContext(programs: [p1], courses: [c1]);
        var evaluator = new ClassAssistantDraftEvaluator(context.Object, clock.Object);

        var draft = ClassAssistantDraft.Empty with
        {
            CourseId = 10,
            StartDate = new DateOnly(2026, 12, 2),
            EndDate = new DateOnly(2027, 1, 2),
            Slots = [new DraftSlot(DayOfWeek.Monday, new TimeOnly(19, 0), new TimeOnly(21, 0), null)],
            MentorDeferred = true
        };

        var eval = await evaluator.EvaluateAsync(draft, "vi", CancellationToken.None);

        Assert.Contains(eval.Issues, i => i.Code == DraftIssueCodes.DatesOutsideProgram && i.Blocking);
        var shift = Assert.Single(eval.Choices, c => c.Field == "applyDates" && c.Value == "2027-01-01|2027-02-01");
        Assert.Equal("Đổi sang 01/01/2027 – 01/02/2027", shift.Label);
    }

    [Fact]
    public void Compose_WithBeforeDraft_AcknowledgesOnlyDeltaAndOmitsHeldClassSpam()
    {
        var before = ClassAssistantDraft.Empty with
        {
            Target = DraftTarget.Course,
            BundleToClass = true,
            CreatingCourse = true,
            ProgramId = 1,
            CourseLevel = CourseLevel.Intermediate,
            Name = "AI cơ bản",
            NameIsTemplate = false,
            Slots = [new DraftSlot(DayOfWeek.Monday, new TimeOnly(19, 0), new TimeOnly(21, 0), null)]
        };
        var after = before with { Target = DraftTarget.Class, NewCourseName = "AI PRO" };
        var evaluation = new DraftEvaluation(
            after,
            [DraftField.Dates],
            [],
            [],
            AskMentor: false,
            CanConfirm: false,
            SessionsPreviewCount: null,
            new ResolvedDraftLabels("AI PRO", "Hope 2027", new DateOnly(2027, 1, 1), new DateOnly(2027, 6, 30),
                null, new AssistantTimetable([], false)),
            DraftTarget.Class,
            Course: new CourseDraftDto(1, "Hope 2027", "AI PRO", CourseLevel.Intermediate, null, null));

        var reply = ClassAssistantReplyComposer.Compose(evaluation, AssistantIntent.ProvideInfo, "vi", before);

        Assert.Contains("AI PRO", reply.Text);
        Assert.DoesNotContain("Trung cấp", reply.Text);
        Assert.DoesNotContain("Đang giữ thông tin lớp", reply.Text);
        Assert.Contains("Lớp học từ ngày nào đến ngày nào?", reply.Text);
    }
}
