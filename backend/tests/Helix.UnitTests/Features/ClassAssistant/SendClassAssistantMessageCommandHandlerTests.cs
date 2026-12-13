using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.ClassAssistant.Commands.SendMessage;
using Helix.Application.Features.ClassAssistant.Common;
using Helix.Application.Features.ClassAssistant.Drafts;
using Helix.Application.Features.ClassAssistant.Replies;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.Features.Classes;
using Helix.UnitTests.TestSupport;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.ClassAssistant;

public class SendClassAssistantMessageCommandHandlerTests
{
    private const long ActorId = 5;

    private sealed class Fixture
    {
        public Mock<IApplicationDbContext> Context = MockDbSetFactory.CreateContext();
        public Mock<IClassAssistantInterpreter> Interpreter = new();
        public List<AssistantConversation> Conversations = [];
        public List<AssistantMessage> Messages = [];
        public List<User> Users = [];
        public List<Helix.Domain.Entities.Program> Programs = [];
        public Mock<Microsoft.EntityFrameworkCore.DbSet<Class>> ClassSet = null!;
        public ICurrentUserService CurrentUser = null!;
        public IDateTimeService Clock = AcademicTestData.Clock;
        public AssistantInterpretationRequest? LastRequest;

        public Fixture()
        {
            CurrentUser = ClassReadTestActor.Configure(Context, UserRole.Coordinator, ActorId);
            Users.Add(new User { Id = ActorId, Role = UserRole.Coordinator, Status = UserStatus.Active });
            var program = new Helix.Domain.Entities.Program
            {
                Id = 1, Name = "Hope 2026", Status = ProgramStatus.Active,
                StartDate = new DateOnly(2026, 9, 1), EndDate = new DateOnly(2027, 12, 31)
            };
            Programs.Add(program);
            Context.SetupGet(c => c.Courses).Returns(new List<Course>
            {
                new() { Id = 1, Name = "IELTS B1", ProgramId = 1, Program = program, Status = CourseStatus.Active }
            }.BuildMockDbSet().Object);
            ClassSet = new List<Class>().BuildMockDbSet();
            Context.SetupGet(c => c.Classes).Returns(ClassSet.Object);
            Context.SetupGet(c => c.Sessions).Returns(new List<Session>().BuildMockDbSet().Object);
            Context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
            Interpreter.SetupGet(i => i.IsConfigured).Returns(true);
            Interpreter.Setup(i => i.InterpretAsync(It.IsAny<AssistantInterpretationRequest>(), It.IsAny<CancellationToken>()))
                .Callback<AssistantInterpretationRequest, CancellationToken>((r, _) => LastRequest = r)
                .ReturnsAsync(() => Success());
        }

        public SendClassAssistantMessageCommandHandler Build()
        {
            var conversationSet = Conversations.BuildMockDbSet();
            conversationSet.Setup(s => s.Add(It.IsAny<AssistantConversation>())).Callback<AssistantConversation>(Conversations.Add);
            var messageSet = Messages.BuildMockDbSet();
            messageSet.Setup(s => s.Add(It.IsAny<AssistantMessage>())).Callback<AssistantMessage>(Messages.Add);
            Context.SetupGet(c => c.AssistantConversations).Returns(conversationSet.Object);
            Context.SetupGet(c => c.AssistantMessages).Returns(messageSet.Object);
            Context.SetupGet(c => c.AssistantTurnMetrics).Returns(new List<AssistantTurnMetric>().BuildMockDbSet().Object);
            Context.SetupGet(c => c.Users).Returns(Users.BuildMockDbSet().Object);
            Context.SetupGet(c => c.Programs).Returns(Programs.BuildMockDbSet().Object);
            return new SendClassAssistantMessageCommandHandler(Context.Object, CurrentUser, Interpreter.Object, Clock);
        }

        public static AssistantInterpretationResult Success(AssistantIntent intent = AssistantIntent.ProvideInfo, long? courseId = 1) => new(
            new AssistantInterpretation(intent, courseId, null, null, false, null, null, null, null, false, null),
            "gemini-test", 100, 20, 1500, null);

        public static AssistantInterpretationResult Failure() => new(null, "gemini-test", 100, 0, 20000, AssistantErrorCodes.Failed);

        public AssistantConversation Conversation(long id = 1, long userId = ActorId,
            AssistantConversationStatus status = AssistantConversationStatus.Drafting, int userMessages = 0,
            ClassAssistantDraft? draft = null)
        {
            var conversation = new AssistantConversation
            {
                Id = id, UserId = userId, Status = status, UserMessageCount = userMessages,
                Title = "old", LastMessageAt = DateTimeOffset.UnixEpoch,
                CurrentDraftJson = draft is null ? null : ClassAssistantConversations.WriteDraft(draft)
            };
            Conversations.Add(conversation);
            return conversation;
        }

        public AssistantMessage Message(AssistantConversation conversation, long id, AssistantMessageRole role,
            AssistantMessageKind kind, string content, Guid? clientId = null)
        {
            var message = new AssistantMessage
            {
                Id = id, ConversationId = conversation.Id, Conversation = conversation, ClientMessageId = clientId,
                Role = role, Kind = kind, Content = content
            };
            Messages.Add(message);
            return message;
        }
    }

    private static SendClassAssistantMessageCommand Command(long? conversationId = null, Guid? clientId = null,
        string text = "tạo lớp IELTS B1", string language = "vi") =>
        new(conversationId, clientId ?? Guid.NewGuid(), text, language);

    private static AssistantInterpretationResult Interpreted(AssistantInterpretation interpretation) =>
        new(interpretation, "gemini-test", 100, 20, 1500, null);

    private static AssistantInterpretation Reading(AssistantIntent intent, string? newCourseName = null, string? levelText = null,
        string? programText = null, DateOnly? programStart = null, DateOnly? programEnd = null) =>
        new(intent, null, null, null, false, null, null, null, null, false, null,
            null, programText, programStart, programEnd, null, null, newCourseName, levelText, null, null);

    private static ClassAssistantDraft AwaitingCourse() => ClassAssistantDraft.Empty with
    {
        Target = DraftTarget.Program, Awaiting = DraftTarget.Course, ProgramId = 1,
        Slots = [new DraftSlot(DayOfWeek.Monday, new TimeOnly(19, 0), new TimeOnly(21, 0), null)]
    };

    [Fact]
    public async Task Handle_WhenAwaitingAndUserSaysNo_CompletesConversationWithoutCreating()
    {
        var f = new Fixture();
        var conversation = f.Conversation(draft: AwaitingCourse());
        f.Interpreter.Setup(i => i.InterpretAsync(It.IsAny<AssistantInterpretationRequest>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(Interpreted(Reading(AssistantIntent.Cancel)));

        var turn = await f.Build().Handle(Command(conversation.Id, text: "không"), default);

        Assert.Equal(AssistantConversationStatus.Completed, conversation.Status);
        Assert.Equal(AssistantConversationStatus.Completed, turn.Status);
        Assert.Equal(ClassAssistantReplyComposer.Finished("vi"), turn.AssistantMessage.Content);
        Assert.Null(turn.AssistantMessage.Payload);
        Assert.Equal(AssistantMessageKind.Text, turn.AssistantMessage.Kind);
        Assert.Null(ClassAssistantConversations.ReadDraft(conversation).Awaiting);
        Assert.Null(conversation.CreatedClassId);
        f.ClassSet.Verify(s => s.Add(It.IsAny<Class>()), Times.Never);
    }

    [Theory]
    [InlineData(AssistantIntent.Confirm)]
    [InlineData(AssistantIntent.ProvideInfo)]
    public async Task Handle_WhenAwaitingAndUserSaysYesWithCourseInfo_ContinuesToCourseWithInfo(AssistantIntent intent)
    {
        var f = new Fixture();
        var conversation = f.Conversation(draft: AwaitingCourse());
        f.Interpreter.Setup(i => i.InterpretAsync(It.IsAny<AssistantInterpretationRequest>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(Interpreted(Reading(intent, newCourseName: "AI Basics", levelText: "nhập môn")));

        var turn = await f.Build().Handle(Command(conversation.Id, text: "có, khóa AI Basics nhập môn"), default);

        var stored = ClassAssistantConversations.ReadDraft(conversation);
        Assert.Equal(DraftTarget.Course, stored.Target);
        Assert.Null(stored.Awaiting);
        Assert.Equal("AI Basics", stored.NewCourseName);
        Assert.Equal(CourseLevel.Beginner, stored.CourseLevel);
        Assert.Equal(1, stored.ProgramId);
        Assert.Equal(DayOfWeek.Monday, Assert.Single(stored.Slots!).Day);
        Assert.Equal(AssistantConversationStatus.Drafting, conversation.Status);
        var payload = turn.AssistantMessage.Payload!;
        Assert.Equal(DraftTarget.Course, payload.Target);
        Assert.True(payload.CanConfirm);
        Assert.Equal("AI Basics", payload.Course!.Name);
    }

    [Fact]
    public async Task Handle_WhenAwaitingAndUserSaysYesWithoutInfo_AsksForMissingCourseFields()
    {
        var f = new Fixture();
        var conversation = f.Conversation(draft: AwaitingCourse());
        f.Interpreter.Setup(i => i.InterpretAsync(It.IsAny<AssistantInterpretationRequest>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(Interpreted(Reading(AssistantIntent.Confirm)));

        var turn = await f.Build().Handle(Command(conversation.Id, text: "có"), default);

        Assert.Contains("Khóa này trình độ nào?", turn.AssistantMessage.Content);
        Assert.Equal(3, turn.AssistantMessage.Payload!.Choices.Count(c => c.Field == "level"));
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task Handle_WhenUserRequestsAnotherProgram_PreservesCreatedProgram(bool awaiting)
    {
        var f = new Fixture();
        var draft = AwaitingCourse() with { ProgramCreated = true };
        if (!awaiting) draft = ClassAssistantSteps.Continue(draft);
        var conversation = f.Conversation(draft: draft);
        var original = conversation.CurrentDraftJson;
        var reading = Reading(AssistantIntent.ProvideInfo, programText: "Hope 2028") with { Target = DraftTarget.Program };
        f.Interpreter.Setup(i => i.InterpretAsync(It.IsAny<AssistantInterpretationRequest>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(Interpreted(reading));

        var turn = await f.Build().Handle(Command(conversation.Id), default);

        Assert.Equal(original, conversation.CurrentDraftJson);
        Assert.Equal(awaiting ? ClassAssistantReplyComposer.AwaitingReminder(DraftTarget.Course, "vi")
            : ClassAssistantReplyComposer.AlreadyCreated(DraftTarget.Program, "vi"), turn.AssistantMessage.Content);
    }

    [Fact]
    public async Task Handle_WhenWaitingForCourseAndGivenOnlyProgramDate_PreservesDraft()
    {
        var f = new Fixture();
        var conversation = f.Conversation(draft: AwaitingCourse());
        var original = conversation.CurrentDraftJson;
        var reading = Reading(AssistantIntent.ProvideInfo, programEnd: new DateOnly(2027, 6, 30));
        f.Interpreter.Setup(i => i.InterpretAsync(It.IsAny<AssistantInterpretationRequest>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(Interpreted(reading));

        var turn = await f.Build().Handle(Command(conversation.Id, text: "đổi ngày kết thúc chương trình sang 30/06"), default);

        Assert.Equal(original, conversation.CurrentDraftJson);
        Assert.Equal(ClassAssistantReplyComposer.AwaitingReminder(DraftTarget.Course, "vi"), turn.AssistantMessage.Content);
    }

    [Fact]
    public async Task Handle_WhenAwaitingAndOffTopic_RepeatsQuestion()
    {
        var f = new Fixture();
        var conversation = f.Conversation(draft: AwaitingCourse());
        var before = conversation.CurrentDraftJson;
        f.Interpreter.Setup(i => i.InterpretAsync(It.IsAny<AssistantInterpretationRequest>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(Interpreted(Reading(AssistantIntent.OffTopic)));

        var turn = await f.Build().Handle(Command(conversation.Id, text: "thời tiết hôm nay"), default);

        Assert.Equal(ClassAssistantReplyComposer.AwaitingReminder(DraftTarget.Course, "vi"), turn.AssistantMessage.Content);
        var payload = turn.AssistantMessage.Payload!;
        Assert.Equal(DraftTarget.Course, payload.Awaiting);
        Assert.Equal(["continue", "finish"], payload.Choices.Select(c => c.Field));
        Assert.False(payload.CanConfirm);
        Assert.Equal(before, conversation.CurrentDraftJson);
        Assert.Equal(AssistantConversationStatus.Drafting, conversation.Status);
    }

    [Fact]
    public async Task Handle_WhenTargetProgram_EvaluatesProgramDraft()
    {
        var f = new Fixture();
        var conversation = f.Conversation(draft: ClassAssistantDraft.Empty with { Target = DraftTarget.Program });
        f.Interpreter.Setup(i => i.InterpretAsync(It.IsAny<AssistantInterpretationRequest>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(Interpreted(Reading(AssistantIntent.ProvideInfo, programText: "Hope 2027",
                programStart: new DateOnly(2027, 1, 1), programEnd: new DateOnly(2027, 6, 30))));

        var turn = await f.Build().Handle(Command(conversation.Id, text: "Hope 2027 từ 1/1 đến 30/6"), default);

        var payload = turn.AssistantMessage.Payload!;
        Assert.Equal(DraftTarget.Program, payload.Target);
        Assert.Equal("Hope 2027", payload.Program!.Name);
        Assert.True(payload.CanConfirm);
        Assert.Contains("Bấm nút Tạo chương trình để xác nhận.", turn.AssistantMessage.Content);
        Assert.Equal("Hope 2027", ClassAssistantConversations.ReadDraft(conversation).NewProgramName);
    }

    [Fact]
    public async Task Handle_WhenConversationFinished_ThrowsCompleted()
    {
        var f = new Fixture();
        var conversation = f.Conversation(status: AssistantConversationStatus.Completed);

        var error = await Assert.ThrowsAsync<ConflictException>(() => f.Build().Handle(Command(conversation.Id), default));

        Assert.Equal("ASSISTANT_CONVERSATION_COMPLETED", error.Code);
        Assert.Equal("This conversation has ended.", error.Message);
        f.Interpreter.Verify(i => i.InterpretAsync(It.IsAny<AssistantInterpretationRequest>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_SendsOpenProgramsToInterpreter()
    {
        var f = new Fixture();
        f.Programs.Add(new Helix.Domain.Entities.Program { Id = 2, Name = "Old", Status = ProgramStatus.Archived });
        f.Programs.Add(new Helix.Domain.Entities.Program { Id = 3, Name = "Done", Status = ProgramStatus.Completed });

        await f.Build().Handle(Command(), default);

        var programs = f.LastRequest!.Programs!;
        Assert.Equal("Hope 2026", Assert.Single(programs).Name);
    }

    [Fact]
    public async Task Handle_FirstMessage_CreatesConversationWithTitleAndSavesBothMessages()
    {
        var f = new Fixture();
        var now = new DateTimeOffset(f.Clock.UtcNow);

        var turn = await f.Build().Handle(Command(text: "tạo lớp IELTS B1"), default);

        var conversation = Assert.Single(f.Conversations);
        Assert.Equal("tạo lớp IELTS B1", conversation.Title);
        Assert.Equal(AssistantConversationStatus.Drafting, conversation.Status);
        Assert.Equal(1, conversation.UserMessageCount);
        Assert.Equal(1, conversation.AssistantMessageCount);
        Assert.Equal(2, f.Messages.Count);
        var user = Assert.Single(f.Messages, m => m.Role == AssistantMessageRole.User);
        var reply = Assert.Single(f.Messages, m => m.Role == AssistantMessageRole.Assistant);
        Assert.Equal(now, user.CreatedAt);
        Assert.Equal(now, reply.CreatedAt);
        Assert.Equal(now, conversation.LastMessageAt);
        Assert.Equal(ClassAssistantPromptVersion(), reply.PromptVersion);
        Assert.Equal(100, reply.InputTokens);
        Assert.Equal(AssistantMessageKind.Text, reply.Kind);
        Assert.NotNull(reply.PayloadJson);
        Assert.NotNull(conversation.CurrentDraftJson);
        Assert.Equal(1500, conversation.LatencyMsTotal);
        Assert.Equal(AssistantMessageRole.User, turn.UserMessage.Role);
        Assert.Equal(AssistantMessageRole.Assistant, turn.AssistantMessage.Role);
        f.Context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Exactly(2));
    }

    [Fact]
    public async Task Handle_StampsTheReplyAfterTheModelAnswered()
    {
        var f = new Fixture();
        var current = new DateTime(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc);
        var clock = new Mock<IDateTimeService>();
        clock.SetupGet(c => c.UtcNow).Returns(() => current);
        f.Clock = clock.Object;
        // Gemini takes 12 seconds: the reply and the conversation's last-message time are written after that.
        f.Interpreter.Setup(i => i.InterpretAsync(It.IsAny<AssistantInterpretationRequest>(), It.IsAny<CancellationToken>()))
            .Callback(() => current = current.AddSeconds(12))
            .ReturnsAsync(Fixture.Success());
        var start = new DateTimeOffset(current);

        await f.Build().Handle(Command(), default);

        var user = Assert.Single(f.Messages, m => m.Role == AssistantMessageRole.User);
        var reply = Assert.Single(f.Messages, m => m.Role == AssistantMessageRole.Assistant);
        Assert.Equal(start, user.CreatedAt);
        Assert.Equal(start.AddSeconds(12), reply.CreatedAt);
        Assert.Equal(start.AddSeconds(12), Assert.Single(f.Conversations).LastMessageAt);
    }

    private static string ClassAssistantPromptVersion() => Helix.Application.Features.ClassAssistant.Prompts.ClassAssistantPrompt.Version;

    [Fact]
    public async Task Handle_WhenClientMessageIdAlreadyAnswered_ReturnsSameTurnWithoutCallingInterpreter()
    {
        var f = new Fixture();
        var conversation = f.Conversation(userMessages: 1);
        var clientId = Guid.NewGuid();
        f.Message(conversation, 1, AssistantMessageRole.User, AssistantMessageKind.Text, "hello", clientId);
        f.Message(conversation, 2, AssistantMessageRole.Assistant, AssistantMessageKind.Text, "answer");

        var turn = await f.Build().Handle(Command(conversation.Id, clientId, "ignored"), default);

        Assert.Equal(1, turn.UserMessage.Id);
        Assert.Equal(2, turn.AssistantMessage.Id);
        Assert.Equal("answer", turn.AssistantMessage.Content);
        f.Interpreter.Verify(i => i.InterpretAsync(It.IsAny<AssistantInterpretationRequest>(), It.IsAny<CancellationToken>()), Times.Never);
        Assert.Equal(2, f.Messages.Count);
    }

    [Fact]
    public async Task Handle_WhenLastReplyWasError_RetriesWithoutAddingSecondUserMessage()
    {
        var f = new Fixture();
        var conversation = f.Conversation(userMessages: 1);
        var clientId = Guid.NewGuid();
        f.Message(conversation, 1, AssistantMessageRole.User, AssistantMessageKind.Text, "hello", clientId);
        f.Message(conversation, 2, AssistantMessageRole.Assistant, AssistantMessageKind.Error, "AI failed");

        var turn = await f.Build().Handle(Command(conversation.Id, clientId, "hello"), default);

        f.Interpreter.Verify(i => i.InterpretAsync(It.IsAny<AssistantInterpretationRequest>(), It.IsAny<CancellationToken>()), Times.Once);
        Assert.Single(f.Messages, m => m.Role == AssistantMessageRole.User);
        Assert.Equal(1, turn.UserMessage.Id);
        Assert.Equal(AssistantMessageKind.Text, turn.AssistantMessage.Kind);
        Assert.Equal(1, conversation.UserMessageCount);
    }

    [Fact]
    public async Task Handle_WhenUserMessageSavedWithoutReply_RetriesWithoutAddingSecondUserMessage()
    {
        var f = new Fixture();
        var conversation = f.Conversation(userMessages: 1);
        var clientId = Guid.NewGuid();
        f.Message(conversation, 1, AssistantMessageRole.User, AssistantMessageKind.Text, "hello", clientId);

        await f.Build().Handle(Command(null, clientId, "hello"), default);

        f.Interpreter.Verify(i => i.InterpretAsync(It.IsAny<AssistantInterpretationRequest>(), It.IsAny<CancellationToken>()), Times.Once);
        Assert.Single(f.Messages, m => m.Role == AssistantMessageRole.User);
        Assert.Contains(f.Messages, m => m.Role == AssistantMessageRole.Assistant);
    }

    [Fact]
    public async Task Handle_WhenInterpreterFails_SavesErrorMessageAndCountsError()
    {
        var f = new Fixture();
        f.Interpreter.Setup(i => i.InterpretAsync(It.IsAny<AssistantInterpretationRequest>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(Fixture.Failure());

        var turn = await f.Build().Handle(Command(), default);

        var conversation = Assert.Single(f.Conversations);
        Assert.Equal(AssistantMessageKind.Error, turn.AssistantMessage.Kind);
        Assert.Equal("AI chưa trả lời được. Bạn thử lại, hoặc tạo thủ công.", turn.AssistantMessage.Content);
        Assert.Equal(1, conversation.AiErrorCount);
        Assert.Equal(1, conversation.AssistantMessageCount);
        Assert.Equal(0, conversation.LatencyMsTotal);
        Assert.Equal(100, conversation.InputTokensTotal);
        var reply = Assert.Single(f.Messages, m => m.Role == AssistantMessageRole.Assistant);
        Assert.Equal(AssistantErrorCodes.Failed, reply.ErrorCode);
        Assert.Equal(20000, reply.LatencyMs);
    }

    [Fact]
    public async Task Handle_WhenAssistantNotConfigured_ThrowsServiceUnavailableAndWritesNothing()
    {
        var f = new Fixture();
        f.Interpreter.SetupGet(i => i.IsConfigured).Returns(false);

        var error = await Assert.ThrowsAsync<ServiceUnavailableException>(() => f.Build().Handle(Command(), default));

        Assert.Equal("ASSISTANT_NOT_CONFIGURED", error.Code);
        f.Context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
        Assert.Empty(f.Conversations);
        Assert.Empty(f.Messages);
    }

    [Fact]
    public async Task Handle_WhenCallerIsNotAdminOrCoordinator_ThrowsForbidden()
    {
        var f = new Fixture();
        f.Users[0].Role = UserRole.Student;

        await Assert.ThrowsAsync<ForbiddenAccessException>(() => f.Build().Handle(Command(), default));

        Assert.Empty(f.Messages);
    }

    [Fact]
    public async Task Handle_WhenConversationBelongsToAnotherUser_ThrowsNotFound()
    {
        var f = new Fixture();
        var other = f.Conversation(userId: 99);

        await Assert.ThrowsAsync<NotFoundException>(() => f.Build().Handle(Command(other.Id), default));

        Assert.Empty(f.Messages);
    }

    [Fact]
    public async Task Handle_WhenTwentyMessagesAlreadySent_ThrowsConflict()
    {
        var f = new Fixture();
        var conversation = f.Conversation(userMessages: 20);

        var error = await Assert.ThrowsAsync<ConflictException>(() => f.Build().Handle(Command(conversation.Id), default));

        Assert.Equal("ASSISTANT_CONVERSATION_FULL", error.Code);
        Assert.Empty(f.Messages);
    }

    [Fact]
    public async Task Handle_WhenIntentIsConfirm_DoesNotCreateClass()
    {
        var f = new Fixture();
        f.Interpreter.Setup(i => i.InterpretAsync(It.IsAny<AssistantInterpretationRequest>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(Fixture.Success(AssistantIntent.Confirm));

        await f.Build().Handle(Command(text: "ok tạo đi"), default);

        f.ClassSet.Verify(s => s.Add(It.IsAny<Class>()), Times.Never);
        Assert.Equal(AssistantConversationStatus.Drafting, Assert.Single(f.Conversations).Status);
    }

    [Fact]
    public async Task Handle_WhenIntentIsCancel_ResetsDraft()
    {
        var f = new Fixture();
        var conversation = f.Conversation(userMessages: 1);
        conversation.CurrentDraftJson = ClassAssistantConversations.WriteDraft(
            ClassAssistantDraft.Empty with { CourseId = 1, Name = "B1 Gold", MentorId = 3, ProgramCreated = true, CourseCreated = true });
        f.Interpreter.Setup(i => i.InterpretAsync(It.IsAny<AssistantInterpretationRequest>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(Fixture.Success(AssistantIntent.Cancel, null));

        await f.Build().Handle(Command(conversation.Id, text: "làm lại"), default);

        var draft = ClassAssistantConversations.ReadDraft(conversation);
        Assert.Null(draft.CourseId);
        Assert.Null(draft.Name);
        Assert.Null(draft.MentorId);
        Assert.True(draft.ProgramCreated);
        Assert.True(draft.CourseCreated);
    }

    [Fact]
    public async Task Handle_WhenIntentIsOffTopic_KeepsDraftAndAnswersWithFixedCopy()
    {
        var f = new Fixture();
        var conversation = f.Conversation(userMessages: 1);
        var stored = ClassAssistantConversations.WriteDraft(ClassAssistantDraft.Empty with { CourseId = 1 });
        conversation.CurrentDraftJson = stored;
        f.Interpreter.Setup(i => i.InterpretAsync(It.IsAny<AssistantInterpretationRequest>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(Fixture.Success(AssistantIntent.OffTopic, null));

        var turn = await f.Build().Handle(Command(conversation.Id, text: "thời tiết hôm nay?"), default);

        Assert.Equal("Mình hỗ trợ tạo chương trình, khóa học, lớp học và tra cứu thông tin lớp, lịch dạy của mentor. Câu này mình chưa xử lý được, bạn thử lại hoặc diễn đạt khác nhé.", turn.AssistantMessage.Content);
        Assert.Equal(stored, conversation.CurrentDraftJson);
    }

    [Fact]
    public async Task Handle_WhenEvaluationAsksMentor_StoresMentorAskedFlag()
    {
        var f = new Fixture();
        f.Users.Add(new User { Id = 21, FullName = "Mentor A", Role = UserRole.Mentor, Status = UserStatus.Active });
        var conversation = f.Conversation(userMessages: 1);
        conversation.CurrentDraftJson = ClassAssistantConversations.WriteDraft(ClassAssistantDraft.Empty with
        {
            CourseId = 1,
            StartDate = new DateOnly(2026, 12, 1),
            EndDate = new DateOnly(2027, 2, 28),
            Slots = [new DraftSlot(DayOfWeek.Monday, new TimeOnly(19, 0), new TimeOnly(21, 0), null)]
        });
        f.Interpreter.Setup(i => i.InterpretAsync(It.IsAny<AssistantInterpretationRequest>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(Fixture.Success(AssistantIntent.ProvideInfo, null));

        var turn = await f.Build().Handle(Command(conversation.Id, text: "ok"), default);

        Assert.True(ClassAssistantConversations.ReadDraft(conversation).MentorAsked);
        Assert.True(turn.AssistantMessage.Payload!.AskMentor);
    }

    [Fact]
    public async Task Handle_WhenConversationCompleted_ThrowsConflict()
    {
        var f = new Fixture();
        var conversation = f.Conversation(status: AssistantConversationStatus.Completed);

        var error = await Assert.ThrowsAsync<ConflictException>(() => f.Build().Handle(Command(conversation.Id), default));

        Assert.Equal("ASSISTANT_CONVERSATION_COMPLETED", error.Code);
        f.Interpreter.Verify(i => i.InterpretAsync(It.IsAny<AssistantInterpretationRequest>(), It.IsAny<CancellationToken>()), Times.Never);
        Assert.Empty(f.Messages);
    }

    [Fact]
    public async Task Handle_SendsOnlyCoordinatorMessagesAsHistory()
    {
        var f = new Fixture();
        var conversation = f.Conversation(userMessages: 1);
        f.Message(conversation, 1, AssistantMessageRole.User, AssistantMessageKind.Text, "mentor cô Lan");
        f.Message(conversation, 2, AssistantMessageRole.Assistant, AssistantMessageKind.Text, "Mentor: Lan Nguyễn");

        await f.Build().Handle(Command(conversation.Id, text: "đổi giờ"), default);

        Assert.NotNull(f.LastRequest);
        Assert.All(f.LastRequest!.RecentMessages, line => Assert.Equal(AssistantMessageRole.User, line.Role));
        Assert.Contains(f.LastRequest.RecentMessages, line => line.Text == "mentor cô Lan");
        Assert.DoesNotContain(f.LastRequest.RecentMessages, line => line.Text.Contains("Lan Nguyễn"));
        Assert.Equal("đổi giờ", f.LastRequest.Message);
    }

    [Fact]
    public async Task Handle_WhenRetryTextDiffers_UsesStoredText()
    {
        var f = new Fixture();
        var conversation = f.Conversation(userMessages: 1);
        var clientId = Guid.NewGuid();
        f.Message(conversation, 1, AssistantMessageRole.User, AssistantMessageKind.Text, "stored text", clientId);

        await f.Build().Handle(Command(conversation.Id, clientId, "a different text"), default);

        Assert.Equal("stored text", f.LastRequest!.Message);
    }

    [Theory]
    [InlineData(AssistantMessageRole.User, AssistantMessageKind.Text)]
    [InlineData(AssistantMessageRole.System, AssistantMessageKind.DraftEdit)]
    public async Task Handle_WhenSupersededMessageRetried_ThrowsConflict(AssistantMessageRole role, AssistantMessageKind kind)
    {
        var f = new Fixture();
        var conversation = f.Conversation(userMessages: 2);
        var firstId = Guid.NewGuid();
        f.Message(conversation, 1, AssistantMessageRole.User, AssistantMessageKind.Text, "first", firstId);
        f.Message(conversation, 2, AssistantMessageRole.Assistant, AssistantMessageKind.Error, "failed");
        f.Message(conversation, 3, role, kind, "second", role == AssistantMessageRole.User ? Guid.NewGuid() : null);
        f.Message(conversation, 4, AssistantMessageRole.Assistant, AssistantMessageKind.Text, "answer");

        var error = await Assert.ThrowsAsync<ConflictException>(() => f.Build().Handle(Command(conversation.Id, firstId), default));

        Assert.Equal("ASSISTANT_CONVERSATION_CHANGED", error.Code);
        f.Interpreter.Verify(i => i.InterpretAsync(It.IsAny<AssistantInterpretationRequest>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_WhenRetryConversationIdMismatches_ThrowsNotFound()
    {
        var f = new Fixture();
        var first = f.Conversation(1, userMessages: 1);
        f.Conversation(2);
        var clientId = Guid.NewGuid();
        f.Message(first, 1, AssistantMessageRole.User, AssistantMessageKind.Text, "hello", clientId);

        await Assert.ThrowsAsync<NotFoundException>(() => f.Build().Handle(Command(2, clientId), default));

        f.Interpreter.Verify(i => i.InterpretAsync(It.IsAny<AssistantInterpretationRequest>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_WhenReplyWriterConfigured_UsesNaturalReplyAndRedactsMentorPii()
    {
        var f = new Fixture();
        f.Users.Add(new User { Id = 21, FullName = "Lan Bí Mật", Role = UserRole.Mentor, Status = UserStatus.Active });
        var conversation = f.Conversation(userMessages: 1);
        conversation.CurrentDraftJson = ClassAssistantConversations.WriteDraft(ClassAssistantDraft.Empty with
        {
            CourseId = 1,
            StartDate = new DateOnly(2026, 12, 1),
            EndDate = new DateOnly(2027, 2, 28),
            Slots = [new DraftSlot(DayOfWeek.Monday, new TimeOnly(19, 0), new TimeOnly(21, 0), null)],
            MentorId = 21
        });
        f.Interpreter.Setup(i => i.InterpretAsync(It.IsAny<AssistantInterpretationRequest>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(Interpreted(new AssistantInterpretation(
                AssistantIntent.ProvideInfo, null, null, "Lớp A1", false, null, null, null, null, false, null)));

        AssistantReplyWriterContext? captured = null;
        var writer = new Mock<IClassAssistantReplyWriter>();
        writer.SetupGet(w => w.IsConfigured).Returns(true);
        writer.Setup(w => w.WriteReplyAsync(It.IsAny<AssistantReplyWriterContext>(), It.IsAny<CancellationToken>()))
            .Callback<AssistantReplyWriterContext, CancellationToken>((ctx, _) => captured = ctx)
            .ReturnsAsync(new AssistantReplyWriteResult("Mình đã đặt tên lớp A1, bạn kiểm tra bảng tổng hợp bên dưới nhé!", "gemini-2.5-flash", 40, 18, 320));

        var conversationSet = f.Conversations.BuildMockDbSet();
        conversationSet.Setup(s => s.Add(It.IsAny<AssistantConversation>())).Callback<AssistantConversation>(f.Conversations.Add);
        var messageSet = f.Messages.BuildMockDbSet();
        messageSet.Setup(s => s.Add(It.IsAny<AssistantMessage>())).Callback<AssistantMessage>(f.Messages.Add);
        f.Context.SetupGet(c => c.AssistantConversations).Returns(conversationSet.Object);
        f.Context.SetupGet(c => c.AssistantMessages).Returns(messageSet.Object);
        f.Context.SetupGet(c => c.AssistantTurnMetrics).Returns(new List<AssistantTurnMetric>().BuildMockDbSet().Object);
        f.Context.SetupGet(c => c.Users).Returns(f.Users.BuildMockDbSet().Object);
        f.Context.SetupGet(c => c.Programs).Returns(f.Programs.BuildMockDbSet().Object);

        var handler = new SendClassAssistantMessageCommandHandler(
            f.Context.Object, f.CurrentUser, f.Interpreter.Object, f.Clock, writer.Object);
        var turn = await handler.Handle(Command(conversation.Id, text: "đặt tên là Lớp A1"), default);

        Assert.Equal("Mình đã đặt tên lớp A1, bạn kiểm tra bảng tổng hợp bên dưới nhé!", turn.AssistantMessage.Content);
        Assert.NotNull(captured);
        Assert.DoesNotContain("Lan Bí Mật", string.Join(" ", captured!.KnownSummaryNonPii));
        Assert.DoesNotContain("Lan Bí Mật", string.Join(" ", captured.ChangedThisTurn));
        Assert.Equal(140, conversation.InputTokensTotal);
        Assert.Equal(38, conversation.OutputTokensTotal);
    }
}
