using Helix.Application.Common.Exceptions;
using Helix.Application.Features.ClassAssistant.Commands.SetFeedback;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Moq;

namespace Helix.UnitTests.Features.ClassAssistant;

public class ClassAssistantFeedbackTests
{
    private static SetClassAssistantFeedbackCommandHandler Handler(AssistantTestContext t) => new(t.Db, t.CurrentUser, t.Clock);

    private static (AssistantConversation Conversation, AssistantMessage Reply) Seed(AssistantTestContext t,
        AssistantMessageKind kind = AssistantMessageKind.Text, AssistantMessageRole role = AssistantMessageRole.Assistant,
        long userId = AssistantTestContext.ActorId)
    {
        var conversation = t.Conversation(1, userId);
        return (conversation, t.Message(conversation, 10, role, kind, "reply"));
    }

    private static void ChangeSucceeds(AssistantTestContext t, bool succeeds = true) =>
        t.Context.Setup(c => c.ChangeAssistantFeedbackAsync(It.IsAny<long>(), It.IsAny<long>(), It.IsAny<short?>(), It.IsAny<short?>(),
                It.IsAny<DateTimeOffset?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(succeeds);

    private static void VerifyChange(AssistantTestContext t, long conversationId, long messageId, short? previous, short? rating,
        DateTimeOffset? ratedAt, Times times) =>
        t.Context.Verify(c => c.ChangeAssistantFeedbackAsync(conversationId, messageId, previous, rating, ratedAt, It.IsAny<CancellationToken>()), times);

    [Fact]
    public async Task SetFeedback_FirstVote_StoresVoteAndTimestampThroughTheAtomicUpdate()
    {
        var t = new AssistantTestContext();
        var (conversation, reply) = Seed(t);
        ChangeSucceeds(t);

        var dto = await Handler(t).Handle(new SetClassAssistantFeedbackCommand(reply.Id, 1), default);

        VerifyChange(t, conversation.Id, reply.Id, null, 1, t.Now, Times.Once());
        Assert.Equal((short)1, dto.Message.Feedback);
        Assert.Equal(t.Now, reply.FeedbackAt);
    }

    [Fact]
    public async Task SetFeedback_NeverSavesThroughTheTrackedConversation()
    {
        var t = new AssistantTestContext();
        var (conversation, reply) = Seed(t);
        ChangeSucceeds(t);

        await Handler(t).Handle(new SetClassAssistantFeedbackCommand(reply.Id, 1), default);

        // The vote must not stamp UpdatedAt through the SaveChanges override, nor touch the counters in memory.
        t.VerifySaves(Times.Never());
        Assert.Equal(0, conversation.ThumbsUpCount);
    }

    [Fact]
    public async Task SetFeedback_ReturnsMessageAndTheUnchangedVersion()
    {
        var t = new AssistantTestContext();
        var (conversation, reply) = Seed(t);
        var version = conversation.UpdatedAt;
        ChangeSucceeds(t);

        var result = await Handler(t).Handle(new SetClassAssistantFeedbackCommand(reply.Id, 1), default);

        Assert.Equal(version, result.Version);
        Assert.Equal(version, conversation.UpdatedAt);
        Assert.Equal(reply.Id, result.Message.Id);
    }

    [Fact]
    public async Task SetFeedback_WhenTheVoteChangedElsewhere_ThrowsConflictWithCode()
    {
        var t = new AssistantTestContext();
        var (_, reply) = Seed(t);
        ChangeSucceeds(t, succeeds: false);

        var error = await Assert.ThrowsAsync<ConflictException>(() => Handler(t).Handle(new SetClassAssistantFeedbackCommand(reply.Id, 1), default));

        Assert.Equal("ASSISTANT_CONVERSATION_CHANGED", error.Code);
    }

    [Fact]
    public async Task SetFeedback_SwitchingUpToDown_PassesThePreviousVoteSoCountersMove()
    {
        var t = new AssistantTestContext();
        var (conversation, reply) = Seed(t);
        reply.Feedback = 1;
        conversation.ThumbsUpCount = 1;
        ChangeSucceeds(t);

        var dto = await Handler(t).Handle(new SetClassAssistantFeedbackCommand(reply.Id, -1), default);

        VerifyChange(t, conversation.Id, reply.Id, 1, -1, t.Now, Times.Once());
        Assert.Equal((short)-1, dto.Message.Feedback);
    }

    [Fact]
    public async Task SetFeedback_Clearing_SendsNullRatingAndNullTimestamp()
    {
        var t = new AssistantTestContext();
        var (conversation, reply) = Seed(t);
        reply.Feedback = -1;
        reply.FeedbackAt = t.Now;
        ChangeSucceeds(t);

        var dto = await Handler(t).Handle(new SetClassAssistantFeedbackCommand(reply.Id, null), default);

        VerifyChange(t, conversation.Id, reply.Id, -1, null, null, Times.Once());
        Assert.Null(dto.Message.Feedback);
        Assert.Null(reply.FeedbackAt);
    }

    [Fact]
    public async Task SetFeedback_RepeatingTheSameVote_WritesNothing()
    {
        var t = new AssistantTestContext();
        var (_, reply) = Seed(t);
        reply.Feedback = 1;
        ChangeSucceeds(t);

        var dto = await Handler(t).Handle(new SetClassAssistantFeedbackCommand(reply.Id, 1), default);

        t.Context.Verify(c => c.ChangeAssistantFeedbackAsync(It.IsAny<long>(), It.IsAny<long>(), It.IsAny<short?>(), It.IsAny<short?>(),
            It.IsAny<DateTimeOffset?>(), It.IsAny<CancellationToken>()), Times.Never());
        Assert.Equal((short)1, dto.Message.Feedback);
    }

    [Fact]
    public async Task SetFeedback_OnErrorMessage_ThrowsConflict()
    {
        var t = new AssistantTestContext();
        var (_, reply) = Seed(t, AssistantMessageKind.Error);

        await Assert.ThrowsAsync<ConflictException>(() => Handler(t).Handle(new SetClassAssistantFeedbackCommand(reply.Id, 1), default));

        t.VerifySaves(Times.Never());
    }

    [Fact]
    public async Task SetFeedback_OnSystemOrUserMessage_ThrowsConflict()
    {
        var t = new AssistantTestContext();
        var (_, user) = Seed(t, AssistantMessageKind.Text, AssistantMessageRole.User);

        await Assert.ThrowsAsync<ConflictException>(() => Handler(t).Handle(new SetClassAssistantFeedbackCommand(user.Id, 1), default));
    }

    [Fact]
    public async Task SetFeedback_WhenNotOwner_ThrowsNotFound()
    {
        var t = new AssistantTestContext();
        var (_, reply) = Seed(t, userId: 99);

        await Assert.ThrowsAsync<NotFoundException>(() => Handler(t).Handle(new SetClassAssistantFeedbackCommand(reply.Id, 1), default));

        t.VerifySaves(Times.Never());
    }

    [Fact]
    public async Task SetFeedback_WhenContentPurged_ThrowsNotFound()
    {
        var t = new AssistantTestContext();
        var (conversation, reply) = Seed(t);
        conversation.ContentPurgedAt = t.Now;

        await Assert.ThrowsAsync<NotFoundException>(() => Handler(t).Handle(new SetClassAssistantFeedbackCommand(reply.Id, 1), default));
    }

    [Fact]
    public async Task SetFeedback_WhenCallerIsNotAdminOrCoordinator_ThrowsForbidden()
    {
        var t = new AssistantTestContext(UserRole.Mentor);
        var (_, reply) = Seed(t);

        await Assert.ThrowsAsync<ForbiddenAccessException>(() => Handler(t).Handle(new SetClassAssistantFeedbackCommand(reply.Id, 1), default));
    }

    [Theory]
    [InlineData((short)1, true)]
    [InlineData((short)-1, true)]
    [InlineData(null, true)]
    [InlineData((short)0, false)]
    [InlineData((short)2, false)]
    public void Validate_OnlyAcceptsUpDownOrNull(short? rating, bool valid) =>
        Assert.Equal(valid, new SetClassAssistantFeedbackCommandValidator().Validate(new SetClassAssistantFeedbackCommand(5, rating)).IsValid);

    [Fact]
    public void Validate_WhenMessageIdNotPositive_Fails() =>
        Assert.False(new SetClassAssistantFeedbackCommandValidator().Validate(new SetClassAssistantFeedbackCommand(0, 1)).IsValid);
}
