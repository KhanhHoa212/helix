using System.Text.Json;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.ClassAssistant.Agent;
using Helix.Application.Features.ClassAssistant.Commands.SendMessage;
using Helix.Application.Features.ClassAssistant.Drafts;
using Helix.Application.Features.ClassAssistant.DTOs;
using Helix.Application.Features.ClassAssistant.Replies;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MockQueryable.Moq;
using Moq;
using DomainProgram = Helix.Domain.Entities.Program;

namespace Helix.UnitTests.Features.ClassAssistant;

public sealed class AssistantToolSessionTests
{
    private static readonly DateTime NowUtc = new(2026, 12, 3, 2, 0, 0, DateTimeKind.Utc); // 09:00 VN on 2026-12-03

    private sealed class FakeClock : IDateTimeService
    {
        public DateTime UtcNow => NowUtc;
    }

    private sealed class FakeCurrentUser(long id, UserRole role) : ICurrentUserService
    {
        public string? UserId => id.ToString();
        public string? Email => "coordinator@helix.edu";
        public bool IsAuthenticated => true;
        public string? IpAddress => "127.0.0.1";
        public string? UserAgent => "UnitTest";
        public AuthenticatedActor? ValidatedActor => new(id, role, UserStatus.Active, "Coordinator");
    }

    /// <summary>A catalog over the given context with the evening slot 19:00-21:00 and no open programs or courses unless given.</summary>
    private static AssistantCatalog Catalog(
        IApplicationDbContext context,
        IReadOnlyList<AssistantCourseOption>? courses = null,
        IReadOnlyList<AssistantProgramOption>? programs = null) =>
        new(context, courses ?? [], programs ?? [],
            new AssistantTimetable([new TimetableSlot(1, new TimeOnly(19, 0), new TimeOnly(21, 0))], true));

    private static JsonElement Args(string json) => JsonDocument.Parse(json).RootElement;

    private static Mock<IApplicationDbContext> CreateContextMock(
        List<User>? users = null,
        List<DomainProgram>? programs = null,
        List<Course>? courses = null,
        List<Class>? classes = null,
        List<Session>? sessions = null,
        List<TimetableConfiguration>? timetables = null,
        List<AssistantConversation>? conversations = null,
        List<AssistantMessage>? messages = null)
    {
        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(c => c.Users).Returns((users ?? []).BuildMockDbSet().Object);
        context.SetupGet(c => c.Programs).Returns((programs ?? []).BuildMockDbSet().Object);
        context.SetupGet(c => c.Courses).Returns((courses ?? []).BuildMockDbSet().Object);
        context.SetupGet(c => c.Classes).Returns((classes ?? []).BuildMockDbSet().Object);
        context.SetupGet(c => c.Sessions).Returns((sessions ?? []).BuildMockDbSet().Object);
        context.SetupGet(c => c.TimetableConfigurations).Returns((timetables ??
        [
            new TimetableConfiguration
            {
                Id = 1,
                Slots = [new TimetableSlot(1, new TimeOnly(19, 0), new TimeOnly(21, 0))]
            }
        ]).BuildMockDbSet().Object);

        var convList = conversations ?? [];
        var msgList = messages ?? [];
        var convSet = convList.BuildMockDbSet();
        convSet.Setup(s => s.Add(It.IsAny<AssistantConversation>()))
            .Callback<AssistantConversation>(c =>
            {
                if (c.Id == 0) c.Id = convList.Count + 1;
                convList.Add(c);
            });
        var msgSet = msgList.BuildMockDbSet();
        msgSet.Setup(s => s.Add(It.IsAny<AssistantMessage>()))
            .Callback<AssistantMessage>(m =>
            {
                if (m.Id == 0) m.Id = msgList.Count + 1;
                msgList.Add(m);
            });

        context.SetupGet(c => c.AssistantConversations).Returns(convSet.Object);
        context.SetupGet(c => c.AssistantMessages).Returns(msgSet.Object);
        context.SetupGet(c => c.AssistantTurnMetrics).Returns(new List<AssistantTurnMetric>().BuildMockDbSet().Object);
        context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        return context;
    }

    [Fact]
    public async Task ExecuteAsync_GetSchoolCatalog_ReturnsFilteredCatalogExistingClassesAndTimetable()
    {
        var program = new DomainProgram
        {
            Id = 1,
            Name = "Hope 2027",
            Status = ProgramStatus.Active,
            StartDate = new(2027, 1, 1),
            EndDate = new(2027, 6, 30)
        };
        var course = new Course
        {
            Id = 10,
            ProgramId = 1,
            Program = program,
            Name = "AI PRO",
            Status = CourseStatus.Active
        };
        var classes = new List<Class>
        {
            new()
            {
                Id = 100,
                CourseId = 10,
                Course = course,
                Name = "AI-PRO-01",
                Status = ClassStatus.Upcoming,
                StartDate = new(2027, 1, 10),
                EndDate = new(2027, 3, 10),
                SchedulePattern = "T2, T4 · 19:00-21:00",
                Capacity = 25,
                MentorId = 7
            }
        };

        var context = CreateContextMock(programs: [program], courses: [course], classes: classes);
        var session = new AssistantToolSession(
            context.Object,
            new FakeClock(),
            ClassAssistantDraft.Empty,
            "vi",
            Catalog(
                context.Object,
                [new AssistantCourseOption(10, "AI PRO", "Hope 2027", new(2027, 1, 1), new(2027, 6, 30), ProgramStatus.Active, 1)],
                [new AssistantProgramOption(1, "Hope 2027", NowUtc, new(2027, 1, 1), new(2027, 6, 30), ProgramStatus.Active)]));

        var output = await session.ExecuteAsync("get_school_catalog", Args("""{"courseQuery":"AI PRO"}"""), default);

        Assert.Equal(1, output.GetProperty("openPrograms").GetArrayLength());
        Assert.Equal(1, output.GetProperty("openCourses").GetArrayLength());
        Assert.Equal(1, output.GetProperty("openCourses")[0].GetProperty("existingClassCount").GetInt32());
        Assert.Equal("AI-PRO-01", output.GetProperty("existingClasses")[0].GetProperty("name").GetString());
        Assert.Equal("T2, T4 · 19:00-21:00", output.GetProperty("existingClasses")[0].GetProperty("scheduleSummary").GetString());
        Assert.True(output.GetProperty("timetable").GetProperty("isConfigured").GetBoolean());
    }

    [Fact]
    public async Task ExecuteAsync_CheckMentorAvailability_RanksFreeMentorsByLoadDetectsConflictAndRedactsPii()
    {
        var activeProgram = new DomainProgram { Id = 1, Status = ProgramStatus.Active };
        var activeCourse = new Course { Id = 10, Status = CourseStatus.Active, Program = activeProgram };
        var users = new List<User>
        {
            new()
            {
                Id = 1,
                FullName = "Phạm Thùy Linh",
                Email = "linh@secret.internal",
                Phone = "0901112222",
                Role = UserRole.Mentor,
                Status = UserStatus.Active
            },
            new()
            {
                Id = 2,
                FullName = "Đỗ Minh Đức",
                Email = "duc@secret.internal",
                Phone = "0903334444",
                Role = UserRole.Mentor,
                Status = UserStatus.Active
            },
            new()
            {
                Id = 3,
                FullName = "Vũ Hải Yến",
                Email = "yen@secret.internal",
                Role = UserRole.Mentor,
                Status = UserStatus.Active
            },
            new()
            {
                Id = 4,
                FullName = "Ngưng Hoạt Động",
                Email = "inactive@secret.internal",
                Role = UserRole.Mentor,
                Status = UserStatus.Inactive
            }
        };

        var classes = new List<Class>
        {
            new()
            {
                Id = 200,
                MentorId = 1,
                Status = ClassStatus.Upcoming,
                StartDate = new(2026, 12, 1),
                EndDate = new(2027, 1, 15),
                ScheduleSlots = [new ClassScheduleSlot(DayOfWeek.Monday, new TimeOnly(19, 0), new TimeOnly(21, 0))],
                Course = activeCourse
            },
            new()
            {
                Id = 201,
                MentorId = 3,
                Status = ClassStatus.InProgress,
                StartDate = new(2026, 12, 1),
                EndDate = new(2027, 1, 15),
                ScheduleSlots = [new ClassScheduleSlot(DayOfWeek.Tuesday, new TimeOnly(19, 0), new TimeOnly(21, 0))],
                Course = activeCourse
            }
        };

        var context = CreateContextMock(users: users, classes: classes);
        var session = new AssistantToolSession(
            context.Object, new FakeClock(), ClassAssistantDraft.Empty, "vi",
            new AssistantCatalog(context.Object, [], [], new AssistantTimetable([], true)));

        var output = await session.ExecuteAsync("check_mentor_availability", Args("""
        {
          "startDate": "2026-12-03",
          "endDate": "2026-12-31",
          "slots": [{ "day": "Monday", "start": "19:00", "end": "21:00" }]
        }
        """), default);

        var rawJson = output.GetRawText();
        Assert.DoesNotContain("secret.internal", rawJson);
        Assert.DoesNotContain("0901112222", rawJson);
        Assert.DoesNotContain("Ngưng Hoạt Động", rawJson);

        Assert.True(output.GetProperty("scheduleChecked").GetBoolean());
        var mentors = output.GetProperty("mentors");
        Assert.Equal(3, mentors.GetArrayLength());

        // Ranked: free with 0 active classes -> free with 1 active class -> busy/conflict
        Assert.Equal("Đỗ Minh Đức", mentors[0].GetProperty("fullName").GetString());
        Assert.True(mentors[0].GetProperty("isFree").GetBoolean());
        Assert.Equal(0, mentors[0].GetProperty("activeClassCount").GetInt32());

        Assert.Equal("Vũ Hải Yến", mentors[1].GetProperty("fullName").GetString());
        Assert.True(mentors[1].GetProperty("isFree").GetBoolean());
        Assert.Equal(1, mentors[1].GetProperty("activeClassCount").GetInt32());

        Assert.Equal("Phạm Thùy Linh", mentors[2].GetProperty("fullName").GetString());
        Assert.False(mentors[2].GetProperty("isFree").GetBoolean());
        Assert.False(string.IsNullOrWhiteSpace(mentors[2].GetProperty("conflictReason").GetString()));
    }

    [Fact]
    public async Task ExecuteAsync_BundleFlowNewProgramCourseAndClass_WithSuggestedDateFix_ReachesCanConfirmWithoutDbWrite()
    {
        var users = new List<User>
        {
            new() { Id = 2, FullName = "Đỗ Minh Đức", Role = UserRole.Mentor, Status = UserStatus.Active }
        };
        var context = CreateContextMock(users: users);
        var session = new AssistantToolSession(
            context.Object,
            new FakeClock(),
            ClassAssistantDraft.Empty,
            "vi",
            Catalog(context.Object));

        // 1. Coordinator asks to open a class with schedule and mentor.
        await session.ExecuteAsync("configure_class_draft", Args("""
        {
          "name": "AI cơ bản",
          "mentorId": 2,
          "slots": [
            { "day": "Monday", "start": "19:00", "end": "21:00" },
            { "day": "Wednesday", "start": "19:00", "end": "21:00" }
          ]
        }
        """), default);

        // 2. Coordinator starts creating new program "Fa26" with Dec 3..Dec 31.
        await session.ExecuteAsync("configure_new_program_draft", Args("""
        {
          "enable": true,
          "name": "Fa26",
          "startDate": "2026-12-03",
          "endDate": "2026-12-31"
        }
        """), default);

        // 3. Coordinator names the new course verbatim ("ABCD", Intermediate).
        await session.ExecuteAsync("configure_new_course_draft", Args("""
        {
          "enable": true,
          "name": "ABCD",
          "level": "Trung cấp"
        }
        """), default);

        Assert.True(session.State.CurrentDraft.BundleToClass);
        Assert.Equal("ABCD", session.State.CurrentDraft.NewCourseName);
        Assert.Equal(CourseLevel.Intermediate, session.State.CurrentDraft.CourseLevel);

        // 4. Setting class dates outside program triggers DatesOutsideProgram + suggestedDateFixes.
        var mismatch = await session.ExecuteAsync("configure_class_draft", Args("""
        {
          "startDate": "2027-01-01",
          "endDate": "2027-02-01"
        }
        """), default);

        Assert.False(mismatch.GetProperty("canConfirm").GetBoolean());
        Assert.Contains(
            mismatch.GetProperty("blockingIssues").EnumerateArray().Select(x => x.GetProperty("code").GetString()),
            c => c == DraftIssueCodes.DatesOutsideProgram);
        Assert.True(mismatch.GetProperty("suggestedDateFixes").GetArrayLength() > 0);

        // 5. Applying suggested date fix yields complete confirmable bundle with zero DB SaveChanges calls.
        var ready = await session.ExecuteAsync("configure_class_draft", Args("""
        {
          "startDate": "2026-12-03",
          "endDate": "2026-12-31"
        }
        """), default);

        Assert.True(ready.GetProperty("canConfirm").GetBoolean());
        Assert.True(session.State.LatestEvaluation!.SessionsPreviewCount > 0);
        Assert.Equal("Fa26", session.State.CurrentDraft.NewProgramName);
        Assert.Equal("ABCD", session.State.CurrentDraft.NewCourseName);
        Assert.Equal("AI cơ bản", session.State.CurrentDraft.Name);

        context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task SendHandler_WhenAgentConfigured_PersistsEvaluatedPayloadAndHandlesFinishConversation()
    {
        var users = new List<User>
        {
            new() { Id = 10, FullName = "Coordinator", Email = "coord@helix.edu", Role = UserRole.Coordinator, Status = UserStatus.Active }
        };
        var conversations = new List<AssistantConversation>();
        var messages = new List<AssistantMessage>();
        var context = CreateContextMock(users: users, conversations: conversations, messages: messages);

        var interpreter = new Mock<IClassAssistantInterpreter>(MockBehavior.Strict);
        var agent = new Mock<IClassAssistantAgent>();
        agent.SetupGet(a => a.IsConfigured).Returns(true);

        // Turn 1: agent drafts a new standalone program using tool session.
        agent.Setup(a => a.RunTurnAsync(
                It.Is<AssistantAgentRequest>(r => r.CoordinatorMessage.Contains("Fa26")),
                It.IsAny<IAssistantToolSession>(),
                It.IsAny<CancellationToken>()))
            .Returns<AssistantAgentRequest, IAssistantToolSession, CancellationToken>(async (_, toolSession, ct) =>
            {
                await toolSession.ExecuteAsync("configure_new_program_draft", Args("""
                {
                  "enable": true,
                  "standaloneOnly": true,
                  "name": "Fa26",
                  "startDate": "2026-12-03",
                  "endDate": "2026-12-31"
                }
                """), ct);

                return new AssistantAgentResult(
                    Succeeded: true,
                    ReplyText: "Mình đã chuẩn bị xong thông tin chương trình Fa26, bạn kiểm tra bảng xác nhận bên dưới nhé.",
                    FinalDraft: toolSession.State.CurrentDraft,
                    FinalEvaluation: toolSession.State.LatestEvaluation,
                    FinishedConversation: false,
                    DraftReset: false,
                    Model: "gemini-2.5-flash",
                    InputTokens: 210,
                    OutputTokens: 55,
                    LatencyMs: 640,
                    ErrorCode: null);
            });

        var handler = new SendClassAssistantMessageCommandHandler(
            context.Object,
            new FakeCurrentUser(10, UserRole.Coordinator),
            interpreter.Object,
            new FakeClock(),
            replyWriter: null,
            agent: agent.Object);

        var turn1 = await handler.Handle(
            new SendClassAssistantMessageCommand(null, Guid.NewGuid(), "Tạo chương trình Fa26 từ 3/12 đến 31/12/2026", "vi"),
            default);

        Assert.Equal(AssistantConversationStatus.Drafting, turn1.Status);
        Assert.NotNull(turn1.AssistantMessage.Payload);
        Assert.True(turn1.AssistantMessage.Payload!.CanConfirm);
        Assert.Equal("Fa26", turn1.AssistantMessage.Payload.Program!.Name);
        Assert.Equal(210, conversations[0].InputTokensTotal);
        Assert.Equal(55, conversations[0].OutputTokensTotal);
        Assert.Equal("class-assistant-agent-v4", messages.Last().PromptVersion);

        // Turn 2: the coordinator answered "no" to the waiting yes/no question, so finish_conversation is allowed.
        conversations[0].CurrentDraftJson = Helix.Application.Features.ClassAssistant.Common.ClassAssistantConversations.WriteDraft(
            Helix.Application.Features.ClassAssistant.Common.ClassAssistantConversations.ReadDraft(conversations[0])
                with { Awaiting = DraftTarget.Course });
        agent.Setup(a => a.RunTurnAsync(
                It.Is<AssistantAgentRequest>(r => r.CoordinatorMessage == "Không cần tạo thêm"),
                It.IsAny<IAssistantToolSession>(),
                It.IsAny<CancellationToken>()))
            .Returns<AssistantAgentRequest, IAssistantToolSession, CancellationToken>(async (_, toolSession, ct) =>
            {
                await toolSession.ExecuteAsync("manage_conversation_flow", Args("""{"action":"finish_conversation"}"""), ct);
                return new AssistantAgentResult(
                    Succeeded: true,
                    ReplyText: "Xong rồi nhé! Khi nào cần hỗ trợ tạo mới, bạn cứ nhắn lại.",
                    FinalDraft: toolSession.State.CurrentDraft,
                    FinalEvaluation: null,
                    FinishedConversation: true,
                    DraftReset: false,
                    Model: "gemini-2.5-flash",
                    InputTokens: 90,
                    OutputTokens: 20,
                    LatencyMs: 300,
                    ErrorCode: null);
            });

        var turn2 = await handler.Handle(
            new SendClassAssistantMessageCommand(turn1.ConversationId, Guid.NewGuid(), "Không cần tạo thêm", "vi"),
            default);

        Assert.Equal(AssistantConversationStatus.Completed, turn2.Status);
        Assert.Equal(AssistantConversationStatus.Completed, conversations[0].Status);
        Assert.Equal(300, conversations[0].InputTokensTotal);
    }

    [Fact]
    public async Task ExecuteAsync_EveryKnownToolHasAHandler()
    {
        foreach (var name in Helix.Application.Contracts.Services.AssistantToolNames.Known)
        {
            var session = EmptySession(ClassAssistantDraft.Empty);

            var output = await session.ExecuteAsync(name, Args("{}"), default);

            if (output.TryGetProperty("error", out var error))
                Assert.False(error.GetString()!.StartsWith("Unknown tool", StringComparison.Ordinal), name);
        }
    }

    private static AssistantToolSession EmptySession(ClassAssistantDraft draft)
    {
        var context = CreateContextMock().Object;
        return new(context, new FakeClock(), draft, "vi", Catalog(context));
    }

    [Fact]
    public async Task ExecuteAsync_FinishConversationWhileDraftInProgress_ReturnsErrorAndKeepsState()
    {
        var draft = ClassAssistantDraft.Empty with { Target = DraftTarget.Program, CreatingProgram = true, NewProgramName = "Fa26" };
        var session = EmptySession(draft);

        var output = await session.ExecuteAsync("manage_conversation_flow", Args("""{"action":"finish_conversation"}"""), default);

        Assert.True(output.TryGetProperty("error", out var error));
        Assert.Contains("cannot be ended", error.GetString());
        Assert.False(session.State.FinishedConversation);
        Assert.Equal(draft, session.State.CurrentDraft);
        Assert.Null(session.State.LatestEvaluation);
    }

    [Fact]
    public async Task ExecuteAsync_FinishConversationWhileAwaitingYesNo_FinishesAndClearsAwaiting()
    {
        var session = EmptySession(ClassAssistantDraft.Empty with { Awaiting = DraftTarget.Course, ProgramCreated = true });

        var output = await session.ExecuteAsync("manage_conversation_flow", Args("""{"action":"finish_conversation"}"""), default);

        Assert.True(output.GetProperty("finished").GetBoolean());
        Assert.True(session.State.FinishedConversation);
        Assert.Null(session.State.CurrentDraft.Awaiting);
    }

    [Fact]
    public async Task ExecuteAsync_ResetAll_KeepsWorkingWithoutAwaitingQuestion()
    {
        var session = EmptySession(ClassAssistantDraft.Empty with { Target = DraftTarget.Program, NewProgramName = "Fa26", ProgramCreated = true });

        var output = await session.ExecuteAsync("manage_conversation_flow", Args("""{"action":"reset_all"}"""), default);

        Assert.False(output.TryGetProperty("error", out _));
        Assert.True(session.State.DraftReset);
        Assert.False(session.State.FinishedConversation);
        Assert.Null(session.State.CurrentDraft.NewProgramName);
        Assert.True(session.State.CurrentDraft.ProgramCreated);
    }

    [Fact]
    public async Task BundleEvaluator_WhenDuplicateProgramNameReachesReview_PreservesNoticeCodeAndUseExistingChoice()
    {
        var existingProgram = new DomainProgram
        {
            Id = 42,
            Name = "ASP.NET",
            Status = ProgramStatus.Active,
            StartDate = new(2026, 12, 1),
            EndDate = new(2027, 6, 30)
        };
        var context = CreateContextMock(programs: [existingProgram]);
        var draft = ClassAssistantDraft.Empty with
        {
            Target = DraftTarget.Class,
            BundleToClass = true,
            CreatingProgram = true,
            CreatingCourse = true,
            NewProgramName = "ASP.NET",
            ProgramStartDate = new(2026, 12, 1),
            ProgramEndDate = new(2027, 6, 30),
            NewCourseName = "C# tutorial",
            CourseLevel = CourseLevel.Beginner,
            Name = "C# tutorial - Lớp 01",
            NameIsTemplate = true,
            StartDate = new(2026, 12, 3),
            EndDate = new(2026, 12, 31),
            Slots = [new DraftSlot(DayOfWeek.Monday, new TimeOnly(19, 0), new TimeOnly(21, 0), null)],
            MentorDeferred = true
        };

        var catalog = Catalog(
            context.Object,
            programs: [new AssistantProgramOption(42, "ASP.NET", NowUtc, existingProgram.StartDate, existingProgram.EndDate, ProgramStatus.Active)]);
        var evaluation = await new BundleDraftEvaluator(context.Object, new FakeClock())
            .EvaluateAsync(draft, "vi", default, catalog);
        var payload = ClassAssistantReplyComposer.ToPayload(evaluation, "vi");

        Assert.True(payload.CanConfirm);
        var notice = Assert.Single(payload.Notices!);
        Assert.False(notice.Blocking);
        Assert.Equal(DraftIssueCodes.DuplicateProgramName, notice.Code);
        var useExisting = Assert.Single(payload.Choices, c => c.Field == "useExisting");
        Assert.Equal("program:42", useExisting.Value);
    }

    [Fact]
    public async Task ExecuteAsync_CheckMentorAvailability_WithPartOfDayAndNoDates_UsesDefaultWindowAndDetectsEveningConflict()
    {
        var activeProgram = new DomainProgram { Id = 1, Status = ProgramStatus.Active };
        var activeCourse = new Course { Id = 10, Status = CourseStatus.Active, Program = activeProgram };
        var users = new List<User>
        {
            new() { Id = 1, FullName = "Thầy Kiên", Email = "kien@secret.internal", Role = UserRole.Mentor, Status = UserStatus.Active },
            new() { Id = 2, FullName = "Đỗ Minh Đức", Email = "duc@secret.internal", Role = UserRole.Mentor, Status = UserStatus.Active }
        };
        var classes = new List<Class>
        {
            new()
            {
                Id = 301,
                Name = "English Evening B1",
                MentorId = 1,
                Status = ClassStatus.InProgress,
                StartDate = new(2026, 12, 1),
                EndDate = new(2027, 1, 31),
                SchedulePattern = "T3, T5 · 19:00-21:00",
                ScheduleSlots = [new ClassScheduleSlot(DayOfWeek.Tuesday, new TimeOnly(19, 0), new TimeOnly(21, 0))],
                Course = activeCourse
            }
        };

        var context = CreateContextMock(users: users, classes: classes);
        var session = new AssistantToolSession(
            context.Object,
            new FakeClock(),
            ClassAssistantDraft.Empty,
            "vi",
            Catalog(context.Object));

        var output = await session.ExecuteAsync("check_mentor_availability", Args("""
        {
          "slots": [
            { "day": "Tuesday", "partOfDay": "evening" },
            { "day": "Thursday", "partOfDay": "evening" }
          ]
        }
        """), default);

        Assert.True(output.GetProperty("scheduleChecked").GetBoolean());
        Assert.True(output.GetProperty("usedDefaultWindow").GetBoolean());
        Assert.Equal(1, output.GetProperty("freeCount").GetInt32());
        Assert.DoesNotContain("secret.internal", output.GetRawText());

        var mentors = output.GetProperty("mentors");
        Assert.Equal("Đỗ Minh Đức", mentors[0].GetProperty("fullName").GetString());
        Assert.True(mentors[0].GetProperty("isFree").GetBoolean());
        Assert.Equal("Thầy Kiên", mentors[1].GetProperty("fullName").GetString());
        Assert.False(mentors[1].GetProperty("isFree").GetBoolean());
    }

    [Fact]
    public async Task ExecuteAsync_QuerySchoolData_OverviewAndStudents_ReturnsRealCountsWithoutPii()
    {
        var activeProgram = new DomainProgram { Id = 1, Name = "Hope 2026", Status = ProgramStatus.Active };
        var activeCourse = new Course { Id = 10, Name = "Basic English", Status = CourseStatus.Active, Program = activeProgram };
        var cls = new Class
        {
            Id = 50,
            Name = "Basic 01",
            Status = ClassStatus.InProgress,
            Course = activeCourse,
            SchedulePattern = "T2, T4 · 19:00-20:30"
        };
        var student = new User
        {
            Id = 99,
            FullName = "Nguyễn Văn An",
            Email = "an@secret.internal",
            Phone = "0999888777",
            Role = UserRole.Student,
            Status = UserStatus.Active,
            Enrollments = [new Enrollment { ClassId = 50, Class = cls, StudentId = 99, Status = EnrollmentStatus.Active }]
        };
        var mentor = new User
        {
            Id = 100,
            FullName = "Cô Lan",
            Email = "lan@secret.internal",
            Role = UserRole.Mentor,
            Status = UserStatus.Active
        };

        var context = CreateContextMock(users: [student, mentor], programs: [activeProgram], courses: [activeCourse], classes: [cls]);
        context.SetupGet(c => c.ImportBatches).Returns(new List<ImportBatch>().BuildMockDbSet().Object);

        var session = new AssistantToolSession(context.Object, new FakeClock(), ClassAssistantDraft.Empty, "vi", Catalog(context.Object));

        var overview = await session.ExecuteAsync("query_school_data", Args("""{"scope":"overview"}"""), default);
        Assert.Equal(1, overview.GetProperty("activeUsersByRole").GetProperty("Student").GetInt32());
        Assert.Equal(1, overview.GetProperty("activeUsersByRole").GetProperty("Mentor").GetInt32());
        Assert.Equal(1, overview.GetProperty("activeClassesMissingMentor").GetInt32());

        var studentsOut = await session.ExecuteAsync("query_school_data", Args("""{"scope":"students","query":"An"}"""), default);
        var raw = studentsOut.GetRawText();
        Assert.DoesNotContain("secret.internal", raw);
        Assert.DoesNotContain("0999888777", raw);
        Assert.Equal(1, studentsOut.GetProperty("totalMatched").GetInt32());
        Assert.Equal("Nguyễn Văn An", studentsOut.GetProperty("students")[0].GetProperty("fullName").GetString());
    }

    [Fact]
    public async Task ExecuteAsync_UpdateExistingRecord_UpdatesRecentlyCreatedClassNameCapacityAndMentor()
    {
        var activeProgram = new DomainProgram
        {
            Id = 1,
            Name = "Hope 2026",
            Status = ProgramStatus.Active,
            StartDate = new(2026, 12, 1),
            EndDate = new(2027, 6, 30)
        };
        var activeCourse = new Course { Id = 10, Name = "Basic", Status = CourseStatus.Active, ProgramId = 1, Program = activeProgram };
        var mentor = new User { Id = 5, FullName = "Đỗ Minh Đức", Email = "duc@secret.internal", Role = UserRole.Mentor, Status = UserStatus.Active };
        var cls = new Class
        {
            Id = 77,
            CourseId = 10,
            Course = activeCourse,
            Name = "Tiếng Anh Sơ Cấp 01",
            Capacity = 20,
            Status = ClassStatus.Upcoming,
            StartDate = new(2026, 12, 7),
            EndDate = new(2026, 12, 28),
            ScheduleSlots = [new ClassScheduleSlot(DayOfWeek.Monday, new TimeOnly(19, 0), new TimeOnly(21, 0))],
            SchedulePattern = "T2 (19:00 - 21:00)"
        };

        var sessions = new List<Session>();
        var context = CreateContextMock(users: [mentor], programs: [activeProgram], courses: [activeCourse], classes: [cls], sessions: sessions);
        var sessionSet = sessions.BuildMockDbSet();
        sessionSet.Setup(s => s.AddRange(It.IsAny<IEnumerable<Session>>()))
            .Callback<IEnumerable<Session>>(added => sessions.AddRange(added));
        context.SetupGet(c => c.Sessions).Returns(sessionSet.Object);

        var recentlyCreated = new AssistantCreatedContext(null, null, null, null, 77, cls.Name, null, 20, 0);
        var session = new AssistantToolSession(context.Object, new FakeClock(), ClassAssistantDraft.Empty, "vi", Catalog(context.Object), recentlyCreated);

        var output = await session.ExecuteAsync("update_existing_record", Args("""
        {
          "entityType": "class",
          "name": "Tiếng Anh Sơ Cấp K02",
          "capacity": 30,
          "mentorName": "Đỗ Minh Đức"
        }
        """), default);

        Assert.True(output.GetProperty("updated").GetBoolean());
        Assert.Equal("Tiếng Anh Sơ Cấp K02", cls.Name);
        Assert.Equal(30, cls.Capacity);
        Assert.Equal(5, cls.MentorId);
        Assert.Equal(4, output.GetProperty("sessionsGenerated").GetInt32());
        Assert.Equal(4, sessions.Count);
    }

    [Fact]
    public async Task ExecuteAsync_UpdateExistingRecord_WhenValidationFails_DoesNotMutateTrackedEntity()
    {
        var activeProgram = new DomainProgram
        {
            Id = 1,
            Name = "Hope 2026",
            Status = ProgramStatus.Active,
            StartDate = new(2026, 12, 1),
            EndDate = new(2027, 6, 30)
        };
        var activeCourse = new Course { Id = 10, Name = "Basic", Status = CourseStatus.Active, ProgramId = 1, Program = activeProgram };
        var cls = new Class
        {
            Id = 88,
            CourseId = 10,
            Course = activeCourse,
            Name = "Original Name",
            Capacity = 20,
            Status = ClassStatus.InProgress,
            StartDate = new(2026, 12, 1),
            EndDate = new(2026, 12, 31)
        };

        var context = CreateContextMock(programs: [activeProgram], courses: [activeCourse], classes: [cls]);
        var recentlyCreated = new AssistantCreatedContext(null, null, null, null, 88, cls.Name, null, 20, 0);
        var session = new AssistantToolSession(context.Object, new FakeClock(), ClassAssistantDraft.Empty, "vi", Catalog(context.Object), recentlyCreated);

        // Request BOTH a valid rename AND an invalid capacity (> 200) -> must fail atomically with ZERO mutations.
        var capError = await session.ExecuteAsync("update_existing_record", Args("""
        {
          "entityType": "class",
          "name": "Mutated Name",
          "capacity": 999
        }
        """), default);

        Assert.True(capError.TryGetProperty("error", out _));
        Assert.Equal("Original Name", cls.Name);
        Assert.Equal(20, cls.Capacity);

        // Request shortening endDate on an InProgress class -> must reject and preserve original state.
        var startedError = await session.ExecuteAsync("update_existing_record", Args("""
        {
          "entityType": "class",
          "name": "Mutated Again",
          "endDate": "2026-12-15"
        }
        """), default);

        Assert.True(startedError.TryGetProperty("error", out _));
        Assert.Equal("Original Name", cls.Name);
        Assert.Equal(new DateOnly(2026, 12, 31), cls.EndDate);
        context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task ExecuteAsync_QuerySchoolData_ImportsCountsAllPendingAndOverviewCountsStructuredScheduleSlots()
    {
        var batches = Enumerable.Range(1, 20)
            .Select(i => new ImportBatch
            {
                Id = i,
                FileName = $"batch-{i}.xlsx",
                Status = i <= 18 ? ImportBatchStatus.Pending : ImportBatchStatus.Approved,
                TotalRecords = 10,
                CreatedAt = new DateTimeOffset(2026, 12, 1, 8, 0, 0, TimeSpan.Zero).AddHours(i)
            })
            .ToList();
        var clsWithSlotsOnly = new Class
        {
            Id = 50,
            Name = "Structured Slots Class",
            Status = ClassStatus.Upcoming,
            MentorId = 5,
            SchedulePattern = null,
            ScheduleSlots = [new ClassScheduleSlot(DayOfWeek.Monday, new TimeOnly(19, 0), new TimeOnly(21, 0))]
        };
        var users = new List<User>
        {
            new() { Id = 5, FullName = "Mentor A", Role = UserRole.Mentor, Status = UserStatus.Active }
        };

        var context = CreateContextMock(users: users, classes: [clsWithSlotsOnly]);
        context.SetupGet(c => c.ImportBatches).Returns(batches.BuildMockDbSet().Object);
        var session = new AssistantToolSession(context.Object, new FakeClock(), ClassAssistantDraft.Empty, "vi", Catalog(context.Object));

        var importsOut = await session.ExecuteAsync("query_school_data", Args("""{"scope":"imports"}"""), default);
        Assert.Equal(18, importsOut.GetProperty("pendingReviewCount").GetInt32());
        Assert.Equal(15, importsOut.GetProperty("recentBatches").GetArrayLength());
        Assert.Equal("2026-12-02 04:00", importsOut.GetProperty("recentBatches")[0].GetProperty("createdAt").GetString());

        var overviewOut = await session.ExecuteAsync("query_school_data", Args("""{"scope":"overview"}"""), default);
        Assert.Equal(0, overviewOut.GetProperty("activeClassesMissingSchedule").GetInt32());
        Assert.Equal(1, overviewOut.GetProperty("activeUsersByRole").GetProperty("Mentor").GetInt32());

        var missingOut = await session.ExecuteAsync("query_school_data", Args("""{"scope":"classes","missingSetupOnly":true}"""), default);
        Assert.Equal(0, missingOut.GetProperty("totalMatched").GetInt32());
    }
}
