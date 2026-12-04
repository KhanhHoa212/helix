using Helix.Application.Contracts.Services;
using Helix.Application.Features.ClassAssistant.Commands.SendMessage;
using Helix.Application.Features.ClassAssistant.Common;
using Helix.Application.Features.ClassAssistant.Drafts;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Moq;

namespace Helix.UnitTests.Features.ClassAssistant;

/// <summary>One chat turn is one AI operation for the usage reports: the handler opens it and marks it from the turn metric.</summary>
public class SendClassAssistantUsageOperationTests
{
    private sealed class Fixture
    {
        public AssistantTestContext T = new();
        public Mock<IClassAssistantAgent> Agent = new();
        public Mock<IClassAssistantInterpreter> Interpreter = new();
        public Mock<IAiOperationTracker> Tracker = new();
        public Mock<IAiOperation> Operation = new();
        public AssistantConversation Conversation;

        public Fixture(bool interpreterConfigured = true)
        {
            Agent.SetupGet(a => a.IsConfigured).Returns(true);
            Interpreter.SetupGet(i => i.IsConfigured).Returns(interpreterConfigured);
            Tracker.Setup(t => t.Begin(It.IsAny<AiFeature>(), It.IsAny<CancellationToken>())).Returns(Operation.Object);
            Conversation = T.Conversation(draft: ClassAssistantDraft.Empty);
        }

        public Fixture AgentReturns(AssistantAgentResult result)
        {
            Agent.Setup(a => a.RunTurnAsync(It.IsAny<AssistantAgentRequest>(), It.IsAny<IAssistantToolSession>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(result);
            return this;
        }

        public Task SendAsync(Guid? clientId = null) =>
            new SendClassAssistantMessageCommandHandler(
                T.Db, T.CurrentUser, Interpreter.Object, T.Clock, null, Agent.Object, null, null, Tracker.Object)
                .Handle(new SendClassAssistantMessageCommand(Conversation.Id, clientId ?? Guid.NewGuid(), "tạo chương trình Fa26", "vi"), default);
    }

    private static AssistantAgentResult Result(bool succeeded = true, string? error = null, int latencyMs = 800) =>
        new(succeeded, succeeded ? "ok" : null, ClassAssistantDraft.Empty, null, false, false, "gemini-test",
            50, 10, latencyMs, error, false);

    private static AssistantInterpretationResult InterpreterSuccess() =>
        new(new AssistantInterpretation(AssistantIntent.ProvideInfo, 1, null, null, false, null, null, null, null, false, null),
            "gemini-interp", 100, 20, 1500, null);

    [Fact]
    public async Task Handle_AgentFailsAndInterpreterFallbackAnswers_OneOperationMarkedSucceeded()
    {
        var f = new Fixture().AgentReturns(Result(succeeded: false, error: AssistantErrorCodes.Failed, latencyMs: 3000));
        f.Interpreter.Setup(i => i.InterpretAsync(It.IsAny<AssistantInterpretationRequest>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(InterpreterSuccess());

        await f.SendAsync();

        f.Tracker.Verify(t => t.Begin(AiFeature.AcademicAssistant, It.IsAny<CancellationToken>()), Times.Once);
        f.Operation.Verify(o => o.Succeeded(), Times.Once);
        f.Operation.Verify(o => o.Failed(It.IsAny<string?>()), Times.Never);
        f.Operation.Verify(o => o.Dispose(), Times.AtLeastOnce);
    }

    [Fact]
    public async Task Handle_AgentFailsWithoutFallback_OperationMarkedFailedWithTheTurnErrorCode()
    {
        var f = new Fixture(interpreterConfigured: false).AgentReturns(Result(succeeded: false, error: "ASSISTANT_RATE_LIMITED"));

        await f.SendAsync();

        f.Operation.Verify(o => o.Failed("ASSISTANT_RATE_LIMITED"), Times.Once);
        f.Operation.Verify(o => o.Succeeded(), Times.Never);
    }

    [Fact]
    public async Task Handle_AgentSucceeds_OperationMarkedSucceeded()
    {
        var f = new Fixture().AgentReturns(Result());

        await f.SendAsync();

        f.Tracker.Verify(t => t.Begin(AiFeature.AcademicAssistant, It.IsAny<CancellationToken>()), Times.Once);
        f.Operation.Verify(o => o.Succeeded(), Times.Once);
    }

    [Fact]
    public async Task Handle_RetryThatReturnsTheExistingAnswer_OpensNoOperation()
    {
        var f = new Fixture();
        var conversation = f.Conversation;
        conversation.UserMessageCount = 1;
        var clientId = Guid.NewGuid();
        f.T.Message(conversation, 1, AssistantMessageRole.User, AssistantMessageKind.Text, "hello", clientId);
        f.T.Message(conversation, 2, AssistantMessageRole.Assistant, AssistantMessageKind.Text, "answer");

        await f.SendAsync(clientId);

        f.Tracker.Verify(t => t.Begin(It.IsAny<AiFeature>(), It.IsAny<CancellationToken>()), Times.Never);
        f.Agent.Verify(a => a.RunTurnAsync(It.IsAny<AssistantAgentRequest>(), It.IsAny<IAssistantToolSession>(), It.IsAny<CancellationToken>()), Times.Never);
    }
}
