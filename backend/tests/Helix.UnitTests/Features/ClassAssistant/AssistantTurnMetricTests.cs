using Helix.Application.Contracts.Services;
using Helix.Application.Features.ClassAssistant.Commands.SendMessage;
using Helix.Application.Features.ClassAssistant.Drafts;
using Helix.Application.Features.ClassAssistant.Prompts;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Moq;

namespace Helix.UnitTests.Features.ClassAssistant;

/// <summary>One content-free metric row per answered chat turn, saved with the reply.</summary>
public class AssistantTurnMetricTests
{
    private sealed class Fixture
    {
        public AssistantTestContext T = new();
        public Mock<IClassAssistantAgent> Agent = new();
        public Mock<IClassAssistantInterpreter> Interpreter = new();
        public AssistantConversation Conversation;

        public Fixture()
        {
            Agent.SetupGet(a => a.IsConfigured).Returns(true);
            Interpreter.SetupGet(i => i.IsConfigured).Returns(true);
            Conversation = T.Conversation(draft: ClassAssistantDraft.Empty);
        }

        public Fixture Returns(AssistantAgentResult result)
        {
            Agent.Setup(a => a.RunTurnAsync(It.IsAny<AssistantAgentRequest>(), It.IsAny<IAssistantToolSession>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(result);
            return this;
        }

        public Fixture Interprets(AssistantInterpretationResult result)
        {
            Interpreter.Setup(i => i.InterpretAsync(It.IsAny<AssistantInterpretationRequest>(), It.IsAny<CancellationToken>())).ReturnsAsync(result);
            return this;
        }

        public Task SendAsync(bool useAgent = true, Guid? clientId = null) =>
            new SendClassAssistantMessageCommandHandler(T.Db, T.CurrentUser, Interpreter.Object, T.Clock, null, useAgent ? Agent.Object : null)
                .Handle(new SendClassAssistantMessageCommand(Conversation.Id, clientId ?? Guid.NewGuid(), "tạo chương trình Fa26", "vi"), default);
    }

    private static AssistantAgentResult AgentResult(bool succeeded = true, string? error = null, int latencyMs = 900,
        int? input = 50, int? output = 10, int? hops = 3, bool fallback = false, bool draftChanged = false) =>
        new(succeeded, succeeded ? "ok" : null, ClassAssistantDraft.Empty, null, false, false, "gemini-agent", input, output,
            latencyMs, error, draftChanged, hops, fallback);

    private static AssistantInterpretationResult Interpreted(bool succeeded = true, string? error = null) =>
        new(succeeded
                ? new AssistantInterpretation(AssistantIntent.ProvideInfo, 1, null, null, false, null, null, null, null, false, null)
                : null,
            "gemini-interp", 100, 20, 1500, error);

    [Fact]
    public async Task Handle_WhenAgentAnswers_WritesOneAgentMetricWithHopsAndFallbackFlag()
    {
        var f = new Fixture().Returns(AgentResult(hops: 4, fallback: true));

        await f.SendAsync();

        var metric = Assert.Single(f.T.Metrics);
        Assert.Equal(AssistantTurnPath.Agent, metric.Path);
        Assert.Equal("gemini-agent", metric.Model);
        Assert.Equal(ClassAssistantPrompt.AgentVersion, metric.PromptVersion);
        Assert.True(metric.Succeeded);
        Assert.Null(metric.ErrorCode);
        Assert.Equal(50, metric.InputTokens);
        Assert.Equal(10, metric.OutputTokens);
        Assert.Equal(900, metric.LatencyMs);
        Assert.Equal((short)4, metric.ToolHops);
        Assert.True(metric.UsedFallbackModel);
        Assert.Same(f.Conversation, metric.Conversation);
    }

    [Fact]
    public async Task Handle_WhenAgentFailsAfterChangingDraft_WritesFailedAgentMetricWithErrorCode()
    {
        var f = new Fixture().Returns(AgentResult(succeeded: false, error: AssistantErrorCodes.Timeout, latencyMs: 25000, draftChanged: true));

        await f.SendAsync();

        var metric = Assert.Single(f.T.Metrics);
        Assert.Equal(AssistantTurnPath.Agent, metric.Path);
        Assert.False(metric.Succeeded);
        Assert.Equal(AssistantErrorCodes.Timeout, metric.ErrorCode);
        Assert.Equal(25000, metric.LatencyMs);
        Assert.Equal(1, f.Conversation.AiErrorCount);
    }

    [Fact]
    public async Task Handle_WhenAgentErrorHasNoCode_RecordsGenericFailure()
    {
        var f = new Fixture().Returns(AgentResult(succeeded: false, error: null, draftChanged: true));

        await f.SendAsync();

        Assert.Equal(AssistantErrorCodes.Failed, Assert.Single(f.T.Metrics).ErrorCode);
    }

    [Fact]
    public async Task Handle_WhenNoAgentIsConfigured_WritesInterpreterMetric()
    {
        var f = new Fixture().Interprets(Interpreted());

        await f.SendAsync(useAgent: false);

        var metric = Assert.Single(f.T.Metrics);
        Assert.Equal(AssistantTurnPath.Interpreter, metric.Path);
        Assert.Equal("gemini-interp", metric.Model);
        Assert.Equal(ClassAssistantPrompt.Version, metric.PromptVersion);
        Assert.True(metric.Succeeded);
        Assert.Equal(100, metric.InputTokens);
        Assert.Equal(20, metric.OutputTokens);
        Assert.Equal(1500, metric.LatencyMs);
        Assert.Null(metric.ToolHops);
        Assert.False(metric.UsedFallbackModel);
    }

    [Fact]
    public async Task Handle_WhenInterpreterFails_WritesFailedInterpreterMetric()
    {
        var f = new Fixture().Interprets(Interpreted(succeeded: false, error: AssistantErrorCodes.InvalidResult));

        await f.SendAsync(useAgent: false);

        var metric = Assert.Single(f.T.Metrics);
        Assert.False(metric.Succeeded);
        Assert.Equal(AssistantErrorCodes.InvalidResult, metric.ErrorCode);
    }

    [Fact]
    public async Task Handle_WhenInterpreterFallsBackAfterAgentFailure_WritesFallbackMetricCountingBothCallsTokens()
    {
        var f = new Fixture().Returns(AgentResult(succeeded: false, error: AssistantErrorCodes.Failed, latencyMs: 3000, hops: 1))
            .Interprets(Interpreted());

        await f.SendAsync();

        var metric = Assert.Single(f.T.Metrics);
        Assert.Equal(AssistantTurnPath.InterpreterFallback, metric.Path);
        Assert.Equal("gemini-interp", metric.Model);
        Assert.True(metric.Succeeded);
        // Tokens of the failed agent call and of the interpreter, like the conversation counters.
        Assert.Equal(150, metric.InputTokens);
        Assert.Equal(30, metric.OutputTokens);
        Assert.Equal(f.Conversation.InputTokensTotal, (long)metric.InputTokens!.Value);
        // The failed agent attempt is not part of the latency, as it is not part of the conversation's latency total.
        Assert.Equal(1500, metric.LatencyMs);
        Assert.Equal(1500, f.Conversation.LatencyMsTotal);
    }

    [Fact]
    public async Task Handle_WhenRetryAlreadyHasAnswer_WritesNoMetric()
    {
        var f = new Fixture().Returns(AgentResult());
        f.Conversation.UserMessageCount = 1;
        var clientId = Guid.NewGuid();
        f.T.Message(f.Conversation, 1, AssistantMessageRole.User, AssistantMessageKind.Text, "hello", clientId);
        f.T.Message(f.Conversation, 2, AssistantMessageRole.Assistant, AssistantMessageKind.Text, "answer");

        await f.SendAsync(clientId: clientId);

        Assert.Empty(f.T.Metrics);
        f.Agent.Verify(a => a.RunTurnAsync(It.IsAny<AssistantAgentRequest>(), It.IsAny<IAssistantToolSession>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_WhenTheClientLeaves_WritesNoMetric()
    {
        var f = new Fixture();
        f.Agent.Setup(a => a.RunTurnAsync(It.IsAny<AssistantAgentRequest>(), It.IsAny<IAssistantToolSession>(), It.IsAny<CancellationToken>()))
            .ThrowsAsync(new OperationCanceledException());

        await Assert.ThrowsAsync<OperationCanceledException>(() => f.SendAsync());

        Assert.Empty(f.T.Metrics);
    }

    [Fact]
    public async Task Handle_SavesTheMetricInTheSameSaveAsTheReply()
    {
        var f = new Fixture().Returns(AgentResult());
        var metricsAtSecondSave = -1;
        var saves = 0;
        f.T.Context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .Callback(() => { if (++saves == 2) metricsAtSecondSave = f.T.Metrics.Count; })
            .ReturnsAsync(1);

        await f.SendAsync();

        Assert.Equal(2, saves);
        Assert.Equal(1, metricsAtSecondSave);
    }
}
