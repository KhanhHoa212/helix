using Helix.Application.Contracts.Services;
using Helix.Application.Features.ClassAssistant.Commands.SendMessage;
using Helix.Application.Features.ClassAssistant.Common;
using Helix.Application.Features.ClassAssistant.Drafts;
using Helix.Application.Features.ClassAssistant.Prompts;
using Helix.Application.Features.ClassAssistant.Replies;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Microsoft.Extensions.Logging;
using Moq;

namespace Helix.UnitTests.Features.ClassAssistant;

/// <summary>The handler's treatment of the agent's result: fallback to the interpreter, plain text, no false creation claims.</summary>
public class SendClassAssistantAgentTurnTests
{
    private sealed class Fixture
    {
        public AssistantTestContext T = new();
        public Mock<IClassAssistantAgent> Agent = new();
        public Mock<IClassAssistantInterpreter> Interpreter = new();
        public Mock<ILogger<SendClassAssistantMessageCommandHandler>> Logger = new();
        public AssistantConversation Conversation;

        public List<AssistantProgressStep> Steps { get; } = [];

        public Fixture(ClassAssistantDraft? draft = null, bool interpreterConfigured = true)
        {
            Agent.SetupGet(a => a.IsConfigured).Returns(true);
            Interpreter.SetupGet(i => i.IsConfigured).Returns(interpreterConfigured);
            Conversation = T.Conversation(draft: draft ?? ClassAssistantDraft.Empty);
        }

        public Fixture Returns(AssistantAgentResult result)
        {
            Agent.Setup(a => a.RunTurnAsync(It.IsAny<AssistantAgentRequest>(), It.IsAny<IAssistantToolSession>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(result);
            return this;
        }

        public Task<Helix.Application.Features.ClassAssistant.DTOs.ClassAssistantTurnDto> SendAsync(string language = "vi") =>
            new SendClassAssistantMessageCommandHandler(
                T.Db, T.CurrentUser, Interpreter.Object, T.Clock, null, Agent.Object, Logger.Object, new StepRecorder(Steps))
                .Handle(new SendClassAssistantMessageCommand(Conversation.Id, Guid.NewGuid(), "tạo chương trình Fa26", language), default);

        public void VerifyWarnings(Times times) =>
            Logger.Verify(l => l.Log(LogLevel.Warning, It.IsAny<EventId>(), It.IsAny<It.IsAnyType>(),
                It.IsAny<Exception?>(), It.IsAny<Func<It.IsAnyType, Exception?, string>>()), times);
    }

    private sealed class StepRecorder(List<AssistantProgressStep> steps) : IAssistantTurnProgress
    {
        public ValueTask ReportAsync(AssistantProgressStep step, CancellationToken ct)
        {
            steps.Add(step);
            return ValueTask.CompletedTask;
        }
    }

    private static AssistantAgentResult Result(
        bool succeeded = true, string? reply = "ok", ClassAssistantDraft? draft = null, bool finished = false,
        bool draftChanged = false, int latencyMs = 800, int? input = 50, int? output = 10, string? error = null,
        string[]? tools = null) =>
        new(succeeded, reply, draft ?? ClassAssistantDraft.Empty, null, finished, false, "gemini-test",
            input, output, latencyMs, error, draftChanged, ToolsUsed: tools);

    private static AssistantInterpretationResult InterpreterSuccess() =>
        new(new AssistantInterpretation(AssistantIntent.ProvideInfo, 1, null, null, false, null, null, null, null, false, null),
            "gemini-interp", 100, 20, 1500, null);

    [Fact]
    public async Task Handle_WhenAgentFailsBeforeChangingDraftAndFast_FallsBackToInterpreter()
    {
        var f = new Fixture().Returns(Result(succeeded: false, reply: null, error: AssistantErrorCodes.Failed, latencyMs: 3000));
        f.Interpreter.Setup(i => i.InterpretAsync(It.IsAny<AssistantInterpretationRequest>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(InterpreterSuccess());

        var turn = await f.SendAsync();

        Assert.Equal(AssistantMessageKind.Text, f.T.Messages.Last().Kind);
        Assert.Equal(ClassAssistantPrompt.Version, f.T.Messages.Last().PromptVersion);
        Assert.Equal("gemini-interp", f.T.Messages.Last().Model);
        Assert.Equal(0, f.Conversation.AiErrorCount);
        Assert.Equal(150, f.Conversation.InputTokensTotal);
        Assert.Equal(30, f.Conversation.OutputTokensTotal);
        Assert.Equal(AssistantConversationStatus.Drafting, turn.Status);
        f.Interpreter.Verify(i => i.InterpretAsync(It.IsAny<AssistantInterpretationRequest>(), It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_ReportsSavingBeforeTheSecondTransaction()
    {
        var f = new Fixture().Returns(Result());

        await f.SendAsync();

        Assert.Equal([AssistantProgressStep.Saving], f.Steps);
    }

    [Fact]
    public async Task Handle_WhenTheInterpreterFallbackRuns_ReportsOneThinkingThenSaving()
    {
        var f = new Fixture().Returns(Result(succeeded: false, reply: null, error: AssistantErrorCodes.Failed, latencyMs: 3000));
        f.Interpreter.Setup(i => i.InterpretAsync(It.IsAny<AssistantInterpretationRequest>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(InterpreterSuccess());

        await f.SendAsync();

        Assert.Equal([AssistantProgressStep.Thinking(1), AssistantProgressStep.Saving], f.Steps);
    }

    [Theory]
    [InlineData("vi", "[Thao tác chọn nút: Lan Nguyễn]")]
    [InlineData("en", "[Button choice: Lan Nguyễn]")]
    public async Task Handle_WhenHistoryHoldsAButtonChoice_LabelsItInTheTurnLanguage(string language, string expected)
    {
        var f = new Fixture().Returns(Result());
        f.T.Message(f.Conversation, 1, AssistantMessageRole.User, AssistantMessageKind.DraftEdit, "Lan Nguyễn");
        AssistantAgentRequest? seen = null;
        f.Agent.Setup(a => a.RunTurnAsync(It.IsAny<AssistantAgentRequest>(), It.IsAny<IAssistantToolSession>(), It.IsAny<CancellationToken>()))
            .Callback<AssistantAgentRequest, IAssistantToolSession, CancellationToken>((request, _, _) => seen = request)
            .ReturnsAsync(Result());

        await f.SendAsync(language);

        Assert.Contains(seen!.History, m => m.Role == "user" && m.Content == expected);
    }

    [Fact]
    public async Task Handle_PassesTheProgressToTheAgentRequest()
    {
        var f = new Fixture().Returns(Result());

        await f.SendAsync();

        f.Agent.Verify(a => a.RunTurnAsync(It.Is<AssistantAgentRequest>(r => r.Progress != null), It.IsAny<IAssistantToolSession>(), It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_WhenAgentFailsAndInterpreterFailsToo_StoresErrorAndCountsItOnce()
    {
        var f = new Fixture().Returns(Result(succeeded: false, reply: null, error: AssistantErrorCodes.Failed, latencyMs: 3000));
        f.Interpreter.Setup(i => i.InterpretAsync(It.IsAny<AssistantInterpretationRequest>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new AssistantInterpretationResult(null, "gemini-interp", 100, 0, 900, AssistantErrorCodes.Failed));

        await f.SendAsync();

        Assert.Equal(AssistantMessageKind.Error, f.T.Messages.Last().Kind);
        Assert.Equal(1, f.Conversation.AiErrorCount);
    }

    [Fact]
    public async Task Handle_WhenAgentFailsAfterSlowAttempt_DoesNotCallInterpreter()
    {
        var f = new Fixture().Returns(Result(succeeded: false, reply: null, error: AssistantErrorCodes.Failed, latencyMs: 10001));

        await f.SendAsync();

        Assert.Equal(AssistantMessageKind.Error, f.T.Messages.Last().Kind);
        Assert.Equal(1, f.Conversation.AiErrorCount);
        f.Interpreter.Verify(i => i.InterpretAsync(It.IsAny<AssistantInterpretationRequest>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_WhenAgentFailsAfterDraftChanged_DoesNotCallInterpreter()
    {
        var f = new Fixture().Returns(Result(succeeded: false, reply: null, error: AssistantErrorCodes.Failed, draftChanged: true));

        await f.SendAsync();

        Assert.Equal(AssistantMessageKind.Error, f.T.Messages.Last().Kind);
        f.Interpreter.Verify(i => i.InterpretAsync(It.IsAny<AssistantInterpretationRequest>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_WhenAgentFailsAndInterpreterNotConfigured_StoresError()
    {
        var f = new Fixture(interpreterConfigured: false)
            .Returns(Result(succeeded: false, reply: null, error: AssistantErrorCodes.Failed, latencyMs: 500));

        await f.SendAsync();

        Assert.Equal(AssistantMessageKind.Error, f.T.Messages.Last().Kind);
        Assert.Equal(AssistantErrorCodes.Failed, f.T.Messages.Last().ErrorCode);
        Assert.Equal(1, f.Conversation.AiErrorCount);
    }

    [Fact]
    public async Task Handle_WhenAgentReplyHasMarkdown_StoresPlainText()
    {
        var f = new Fixture().Returns(Result(reply: "**Fa26** sẵn sàng:\n* Bắt đầu 1/12\n* Giờ học 19:00"));

        var turn = await f.SendAsync();

        Assert.Equal("Fa26 sẵn sàng:\n- Bắt đầu 1/12\n- Giờ học 19:00", turn.AssistantMessage.Content);
        Assert.Equal(ClassAssistantPrompt.AgentVersion, f.T.Messages.Last().PromptVersion);
    }

    [Theory]
    [InlineData("Mình đã tạo chương trình Fa26 thành công rồi nhé.")]
    [InlineData("The program has been created.")]
    public async Task Handle_WhenAgentClaimsCreationButNothingWasCreated_ReplacesReplyWithTemplateAndLogsWarning(string claim)
    {
        var f = new Fixture().Returns(Result(reply: claim));

        var turn = await f.SendAsync();

        Assert.False(string.IsNullOrWhiteSpace(turn.AssistantMessage.Content));
        Assert.NotEqual(claim, turn.AssistantMessage.Content);
        f.VerifyWarnings(Times.Once());
    }

    [Fact]
    public async Task Handle_WhenLookupOnlyTurnOnUntouchedDraft_SavesNoPayloadAndKeepsTheStoredDraft()
    {
        const string reply = "Lớp IELTS Tối 01 có 24 buổi.";
        var f = new Fixture().Returns(Result(reply: reply, tools: ["get_class_details"]));
        f.Conversation.CurrentDraftJson = null;

        var turn = await f.SendAsync();

        Assert.Equal(reply, turn.AssistantMessage.Content);
        Assert.Null(turn.AssistantMessage.Payload);
        Assert.Null(f.Conversation.CurrentDraftJson);
        Assert.True(Assert.Single(f.T.Metrics).Succeeded);
    }

    [Fact]
    public async Task Handle_WhenLookupOnlyTurnOnStoredEmptyDraft_SavesNoPayload()
    {
        var f = new Fixture();
        var before = f.Conversation.CurrentDraftJson;
        f.Returns(Result(reply: "Lớp IELTS Tối 01 có 24 buổi.", draft: ClassAssistantConversations.ReadDraft(f.Conversation.CurrentDraftJson), tools: ["get_class_details"]));

        var turn = await f.SendAsync();

        Assert.Null(turn.AssistantMessage.Payload);
        Assert.Equal(before, f.Conversation.CurrentDraftJson);
    }

    [Fact]
    public async Task Handle_WhenLookupOnlyTurnDuringADraft_KeepsTheDraftPayload()
    {
        var draft = ClassAssistantDraft.Empty with { Target = DraftTarget.Program, NewProgramName = "Fa26" };
        var f = new Fixture(draft).Returns(Result(reply: "Lớp A có 24 buổi.", draft: draft));

        var turn = await f.SendAsync();

        Assert.NotNull(turn.AssistantMessage.Payload);
        Assert.NotNull(f.Conversation.CurrentDraftJson);
    }

    [Fact]
    public async Task Handle_WhenLookupOnlyTurnWhileAQuestionWaits_KeepsTheWaitingPayload()
    {
        var draft = ClassAssistantDraft.Empty with { ProgramCreated = true, Awaiting = DraftTarget.Course, ProgramId = 1 };
        var f = new Fixture(draft).Returns(Result(reply: "Lớp A có 24 buổi.", draft: draft));

        var turn = await f.SendAsync();

        Assert.NotNull(turn.AssistantMessage.Payload);
        Assert.Equal(DraftTarget.Course, ClassAssistantConversations.ReadDraft(f.Conversation.CurrentDraftJson).Awaiting);
    }

    [Fact]
    public async Task Handle_WhenLookupReplyOnUntouchedDraftClaimsCreation_UsesLookupUnanswered()
    {
        var f = new Fixture().Returns(Result(reply: "Lớp A đã được tạo từ tháng 11.", tools: ["get_class_details"]));

        var turn = await f.SendAsync();

        Assert.Equal(ClassAssistantReplyComposer.LookupUnanswered("vi"), turn.AssistantMessage.Content);
        Assert.Null(turn.AssistantMessage.Payload);
        f.VerifyWarnings(Times.Once());
    }

    [Fact]
    public async Task Handle_WhenLookupReplyOnUntouchedDraftIsBlank_UsesLookupUnanswered()
    {
        var f = new Fixture().Returns(Result(reply: "   ", tools: ["get_class_details"]));

        var turn = await f.SendAsync();

        Assert.Equal(ClassAssistantReplyComposer.LookupUnanswered("vi"), turn.AssistantMessage.Content);
    }

    [Fact]
    public async Task Handle_WhenNoLookupToolRanAndReplyIsBlankOnUntouchedDraft_UsesTheDraftFallback()
    {
        var f = new Fixture().Returns(Result(reply: "   ", tools: []));

        var turn = await f.SendAsync();

        Assert.NotEqual(ClassAssistantReplyComposer.LookupUnanswered("vi"), turn.AssistantMessage.Content);
        Assert.NotNull(turn.AssistantMessage.Payload);
    }

    [Fact]
    public async Task Handle_WhenNoLookupToolRanAndReplyClaimsCreationOnUntouchedDraft_UsesTheDraftFallback()
    {
        var f = new Fixture().Returns(Result(reply: "Lớp A đã được tạo từ tháng 11.", tools: ["get_school_catalog"]));

        var turn = await f.SendAsync();

        Assert.NotEqual(ClassAssistantReplyComposer.LookupUnanswered("vi"), turn.AssistantMessage.Content);
        Assert.NotNull(turn.AssistantMessage.Payload);
    }

    [Fact]
    public async Task Handle_WhenAgentMentionsRecordCreatedByEarlierConfirm_KeepsReply()
    {
        const string reply = "Chương trình Fa26 đã tạo xong, bạn có muốn tạo khóa học tiếp không?";
        var draft = ClassAssistantDraft.Empty with { ProgramCreated = true, Awaiting = DraftTarget.Course, ProgramId = 1 };
        var f = new Fixture(draft).Returns(Result(reply: reply, draft: draft));

        var turn = await f.SendAsync();

        Assert.Equal(reply, turn.AssistantMessage.Content);
        f.VerifyWarnings(Times.Never());
    }

    [Fact]
    public async Task Handle_WhenAgentInstructsToPressCreate_KeepsReply()
    {
        const string reply = "Bấm Tạo để tạo lớp khi bạn đã kiểm tra bảng xác nhận.";
        var f = new Fixture().Returns(Result(reply: reply));

        var turn = await f.SendAsync();

        Assert.Equal(reply, turn.AssistantMessage.Content);
        f.VerifyWarnings(Times.Never());
    }

    [Fact]
    public async Task Handle_WhenAgentFinishesConversationWithCreationClaim_UsesFinishedTemplate()
    {
        var draft = ClassAssistantDraft.Empty with { Awaiting = null };
        var f = new Fixture().Returns(Result(reply: "Đã tạo xong hết rồi!", draft: draft, finished: true));

        var turn = await f.SendAsync();

        Assert.Equal(AssistantConversationStatus.Completed, turn.Status);
        Assert.NotEqual("Đã tạo xong hết rồi!", turn.AssistantMessage.Content);
        Assert.False(string.IsNullOrWhiteSpace(turn.AssistantMessage.Content));
    }

    [Fact]
    public async Task Handle_WhenPureInquiryWithoutDraftChange_DoesNotAttachDraftChoicesPayload()
    {
        const string reply = "Tối thứ 3 và thứ 5 hiện có 2 mentor đang rảnh: Đỗ Minh Đức và Vũ Hải Yến.";
        var f = new Fixture().Returns(Result(reply: reply, draft: ClassAssistantDraft.Empty, draftChanged: false));

        var turn = await f.SendAsync();

        Assert.Equal(reply, turn.AssistantMessage.Content);
        Assert.Null(turn.AssistantMessage.Payload);
    }

    [Fact]
    public async Task Handle_WhenConversationCompletedAfterClassCreation_ReopensToDraftingAndPassesCreatedContext()
    {
        var f = new Fixture();
        f.Conversation.Status = AssistantConversationStatus.Completed;
        f.Conversation.CreatedClassId = 77;
        f.Conversation.CurrentDraftJson = ClassAssistantConversations.WriteDraft(ClassAssistantDraft.Empty with { Name = "Old Draft" });
        f.T.Classes.Add(new Class
        {
            Id = 77,
            Name = "Tiếng Anh Sơ Cấp 01",
            Capacity = 25,
            Status = ClassStatus.Upcoming
        });

        AssistantAgentRequest? captured = null;
        f.Agent.Setup(a => a.RunTurnAsync(It.IsAny<AssistantAgentRequest>(), It.IsAny<IAssistantToolSession>(), It.IsAny<CancellationToken>()))
            .Callback<AssistantAgentRequest, IAssistantToolSession, CancellationToken>((req, _, _) => captured = req)
            .ReturnsAsync(Result(reply: "Đã cập nhật tên lớp thành K02."));

        var turn = await f.SendAsync();

        Assert.Equal(AssistantConversationStatus.Drafting, turn.Status);
        Assert.Equal(AssistantConversationStatus.Drafting, f.Conversation.Status);
        Assert.Null(ClassAssistantConversations.ReadDraft(f.Conversation).Name);
        Assert.NotNull(captured?.RecentlyCreated);
        Assert.Equal(77, captured!.RecentlyCreated!.ClassId);
        Assert.Equal("Tiếng Anh Sơ Cấp 01", captured.RecentlyCreated.ClassName);
    }

    [Fact]
    public async Task Handle_WhenLookupOnlyTurnAfterARecordWasCreated_KeepsReplyMentioningTheCreation()
    {
        const string reply = "Lớp Tiếng Anh Sơ Cấp 01 đã được tạo và hiện có 24 buổi.";
        var f = new Fixture().Returns(Result(reply: reply, draft: ClassAssistantDraft.Empty, tools: ["get_class_details"]));
        f.Conversation.CreatedClassId = 77;
        f.T.Classes.Add(new Class { Id = 77, Name = "Tiếng Anh Sơ Cấp 01", Capacity = 25, Status = ClassStatus.Upcoming });

        var turn = await f.SendAsync();

        Assert.Equal(reply, turn.AssistantMessage.Content);
        Assert.Null(turn.AssistantMessage.Payload);
    }
}
