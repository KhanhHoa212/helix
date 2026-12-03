using Helix.Application;
using Helix.Application.Common.Exceptions;
using MediatR;
using Microsoft.Extensions.DependencyInjection;
using Helix.Application.Common.Security;
using Helix.Application.Features.ClassAssistant.Commands.DeleteConversation;
using Helix.Application.Features.ClassAssistant.Queries.GetConversation;
using Helix.Application.Features.ClassAssistant.Queries.GetConversations;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;
using Moq;

namespace Helix.UnitTests.Features.ClassAssistant;

public class ClassAssistantHistoryTests
{
    [Fact]
    public async Task GetConversation_ReevaluatesCurrentCardAndPreservesHistoricalPayload()
    {
        var t = new AssistantTestContext();
        var conversation = t.Conversation(draft: AssistantTestContext.CompleteDraft());
        var handler = new GetClassAssistantConversationQueryHandler(t.Db, t.CurrentUser, t.Clock);
        var query = new GetClassAssistantConversationQuery(conversation.Id, "vi");
        var before = await handler.Handle(query, default);
        Assert.True(before.CurrentPayload!.CanConfirm);
        var message = t.Message(conversation, 1, AssistantMessageRole.Assistant, AssistantMessageKind.Text, "ready");
        message.PayloadJson = System.Text.Json.JsonSerializer.Serialize(before.CurrentPayload,
            Helix.Application.Features.ClassAssistant.Common.ClassAssistantJson.Options);

        t.Courses.Clear();
        var after = await handler.Handle(query, default);

        Assert.False(after.CurrentPayload!.CanConfirm);
        Assert.True(Assert.Single(after.Messages).Payload!.CanConfirm);
        Assert.Equal(before.Version, after.Version);
        t.VerifySaves(Times.Never());
    }

    private static readonly DateTimeOffset Base = new(2026, 1, 1, 0, 0, 0, TimeSpan.Zero);

    private static AssistantConversation Seed(AssistantTestContext t, long id, int minutesAgo, long userId = AssistantTestContext.ActorId,
        bool deleted = false, bool purged = false)
    {
        var conversation = t.Conversation(id, userId);
        conversation.LastMessageAt = Base.AddMinutes(-minutesAgo);
        if (deleted) conversation.DeletedAt = Base;
        if (purged) conversation.ContentPurgedAt = Base;
        return conversation;
    }

    private static GetClassAssistantConversationsQueryHandler ListHandler(AssistantTestContext t) => new(t.Db, t.CurrentUser);

    [Fact]
    public async Task GetConversations_ReturnsOnlyCallersVisibleConversationsNewestFirst()
    {
        var t = new AssistantTestContext();
        Seed(t, 1, 30);
        Seed(t, 2, 10);
        Seed(t, 3, 20);
        Seed(t, 4, 5, userId: 99);
        Seed(t, 5, 5, deleted: true);
        Seed(t, 6, 5, purged: true);

        var page = await ListHandler(t).Handle(new GetClassAssistantConversationsQuery(), default);

        Assert.Equal([2L, 3L, 1L], page.Items.Select(i => i.Id));
        Assert.Equal(3, page.TotalCount);
    }

    [Fact]
    public async Task GetConversations_WhenSameTimestamp_OrdersByHigherIdFirst()
    {
        var t = new AssistantTestContext();
        Seed(t, 1, 10);
        Seed(t, 2, 10);
        Seed(t, 3, 10);

        var page = await ListHandler(t).Handle(new GetClassAssistantConversationsQuery(), default);

        Assert.Equal([3L, 2L, 1L], page.Items.Select(i => i.Id));
    }

    [Fact]
    public async Task GetConversations_PaginatesWithTotalCount()
    {
        var t = new AssistantTestContext();
        for (var i = 1; i <= 5; i++) Seed(t, i, i);

        var page = await ListHandler(t).Handle(new GetClassAssistantConversationsQuery(PageNumber: 2, PageSize: 2), default);

        Assert.Equal([3L, 4L], page.Items.Select(item => item.Id));
        Assert.Equal(5, page.TotalCount);
        Assert.Equal(3, page.TotalPages);
        Assert.True(page.HasPreviousPage);
        Assert.True(page.HasNextPage);
    }

    [Fact]
    public async Task GetConversations_FlagsClassRemovedAndReturnsSummaryFields()
    {
        var t = new AssistantTestContext();
        var created = Seed(t, 1, 1);
        created.Status = AssistantConversationStatus.Completed;
        created.ClassCreatedAt = Base;
        created.CreatedClassId = null;
        created.Title = "IELTS B1 - Lớp 01";

        var item = Assert.Single((await ListHandler(t).Handle(new GetClassAssistantConversationsQuery(), default)).Items);

        Assert.True(item.CreatedClassRemoved);
        Assert.Equal("IELTS B1 - Lớp 01", item.Title);
        Assert.Equal(AssistantConversationStatus.Completed, item.Status);
    }

    [Fact]
    public async Task GetConversations_WhenCallerIsNotAdminOrCoordinator_ThrowsForbidden()
    {
        var t = new AssistantTestContext(UserRole.Student);

        await Assert.ThrowsAsync<ForbiddenAccessException>(() => ListHandler(t).Handle(new GetClassAssistantConversationsQuery(), default));
    }

    [Theory]
    [InlineData(1, 101)]
    [InlineData(0, 10)]
    [InlineData(-1, 10)]
    [InlineData(1, 0)]
    [InlineData(21_474_838, 100)]
    public void Validate_WhenPagingOutOfRange_Fails(int pageNumber, int pageSize) =>
        Assert.False(new GetClassAssistantConversationsQueryValidator()
            .Validate(new GetClassAssistantConversationsQuery(pageNumber, pageSize)).IsValid);

    [Fact]
    public void Validate_WhenPagingInRange_Passes()
    {
        var validator = new GetClassAssistantConversationsQueryValidator();
        Assert.True(validator.Validate(new GetClassAssistantConversationsQuery()).IsValid);
        Assert.True(validator.Validate(new GetClassAssistantConversationsQuery(3, 100)).IsValid);
    }

    [Fact]
    public async Task GetConversation_WhenCreatedClassWasDeleted_FlagsCreatedClassRemoved()
    {
        var t = new AssistantTestContext();
        var conversation = t.Conversation(status: AssistantConversationStatus.Completed);
        conversation.ClassCreatedAt = Base;
        conversation.CreatedClassId = null;
        t.Message(conversation, 9, AssistantMessageRole.System, AssistantMessageKind.ClassCreated, "done");
        t.Message(conversation, 3, AssistantMessageRole.User, AssistantMessageKind.Text, "first");
        t.Message(conversation, 4, AssistantMessageRole.Assistant, AssistantMessageKind.Text, "reply");
        t.Message(conversation, 50, AssistantMessageRole.User, AssistantMessageKind.Text, "other conversation").ConversationId = 2;

        var result = await new GetClassAssistantConversationQueryHandler(t.Db, t.CurrentUser, t.Clock)
            .Handle(new GetClassAssistantConversationQuery(conversation.Id), default);

        Assert.True(result.CreatedClassRemoved);
        Assert.Equal([3L, 4L, 9L], result.Messages.Select(m => m.Id));
        Assert.Equal(conversation.UpdatedAt, result.Version);
    }

    [Fact]
    public async Task GetConversation_WhenFinishedWithoutClass_DoesNotFlagClassRemoved()
    {
        var t = new AssistantTestContext();
        var conversation = t.Conversation(status: AssistantConversationStatus.Completed);
        conversation.ProgramCreatedAt = Base;
        conversation.CreatedProgramId = 5;

        var result = await new GetClassAssistantConversationQueryHandler(t.Db, t.CurrentUser, t.Clock)
            .Handle(new GetClassAssistantConversationQuery(conversation.Id), default);

        Assert.False(result.CreatedClassRemoved);
        Assert.Null(result.CreatedClassId);
        Assert.Equal(5, result.CreatedProgramId);
        Assert.False(result.CreatedProgramRemoved);
    }

    [Fact]
    public async Task GetConversations_WhenFinishedWithoutAnything_DoesNotFlagClassRemoved()
    {
        var t = new AssistantTestContext();
        var conversation = Seed(t, 1, 1);
        conversation.Status = AssistantConversationStatus.Completed;

        var item = Assert.Single((await ListHandler(t).Handle(new GetClassAssistantConversationsQuery(), default)).Items);

        Assert.False(item.CreatedClassRemoved);
    }

    [Fact]
    public async Task GetConversation_WhenCreatedProgramDeleted_FlagsProgramRemoved()
    {
        var t = new AssistantTestContext();
        var conversation = t.Conversation();
        conversation.ProgramCreatedAt = Base;
        conversation.CreatedProgramId = null;
        conversation.CourseCreatedAt = Base;
        conversation.CreatedCourseId = 8;

        var result = await new GetClassAssistantConversationQueryHandler(t.Db, t.CurrentUser, t.Clock)
            .Handle(new GetClassAssistantConversationQuery(conversation.Id), default);

        Assert.True(result.CreatedProgramRemoved);
        Assert.Null(result.CreatedProgramId);
        Assert.False(result.CreatedCourseRemoved);
        Assert.Equal(8, result.CreatedCourseId);
        Assert.False(result.CreatedClassRemoved);
    }

    [Fact]
    public async Task GetConversation_WhenCreatedCourseDeleted_FlagsCourseRemoved()
    {
        var t = new AssistantTestContext();
        var conversation = t.Conversation();
        conversation.CourseCreatedAt = Base;

        var result = await new GetClassAssistantConversationQueryHandler(t.Db, t.CurrentUser, t.Clock)
            .Handle(new GetClassAssistantConversationQuery(conversation.Id), default);

        Assert.True(result.CreatedCourseRemoved);
        Assert.False(result.CreatedProgramRemoved);
    }

    [Fact]
    public async Task GetConversations_WhenCreatedClassDeleted_StillFlagsClassRemoved()
    {
        var t = new AssistantTestContext();
        var conversation = Seed(t, 1, 1);
        conversation.Status = AssistantConversationStatus.Completed;
        conversation.ClassCreatedAt = Base;
        conversation.CreatedClassId = null;

        var item = Assert.Single((await ListHandler(t).Handle(new GetClassAssistantConversationsQuery(), default)).Items);

        Assert.True(item.CreatedClassRemoved);
    }

    [Fact]
    public async Task GetConversation_WhenClassStillExists_DoesNotFlagRemoved()
    {
        var t = new AssistantTestContext();
        var conversation = t.Conversation(status: AssistantConversationStatus.Completed);
        conversation.ClassCreatedAt = Base;
        conversation.CreatedClassId = 77;

        var result = await new GetClassAssistantConversationQueryHandler(t.Db, t.CurrentUser, t.Clock)
            .Handle(new GetClassAssistantConversationQuery(conversation.Id), default);

        Assert.False(result.CreatedClassRemoved);
        Assert.Equal(77, result.CreatedClassId);
    }

    [Fact]
    public async Task GetConversation_WhenContentPurged_ThrowsNotFound()
    {
        var t = new AssistantTestContext();
        var conversation = Seed(t, 1, 1, purged: true);

        await Assert.ThrowsAsync<NotFoundException>(() => new GetClassAssistantConversationQueryHandler(t.Db, t.CurrentUser, t.Clock)
            .Handle(new GetClassAssistantConversationQuery(conversation.Id), default));
    }

    [Fact]
    public async Task GetConversation_WhenNotOwner_ThrowsNotFound()
    {
        var t = new AssistantTestContext();
        var other = Seed(t, 1, 1, userId: 99);

        await Assert.ThrowsAsync<NotFoundException>(() => new GetClassAssistantConversationQueryHandler(t.Db, t.CurrentUser, t.Clock)
            .Handle(new GetClassAssistantConversationQuery(other.Id), default));
    }

    [Fact]
    public async Task Delete_WhenOwner_RemovesContentAndSavesOnce()
    {
        var t = new AssistantTestContext();
        var conversation = t.Conversation(draft: AssistantTestContext.CompleteDraft(), userMessages: 2);
        conversation.UserMessageCount = 2;
        conversation.ThumbsUpCount = 1;
        t.Message(conversation, 1, AssistantMessageRole.User, AssistantMessageKind.Text, "a");
        t.Message(conversation, 2, AssistantMessageRole.Assistant, AssistantMessageKind.Text, "b");
        var otherConversation = t.Conversation(2);
        var untouched = t.Message(otherConversation, 3, AssistantMessageRole.User, AssistantMessageKind.Text, "c");

        var auditSet = new Mock<DbSet<AuditLog>>();
        t.Context.SetupGet(c => c.AuditLogs).Returns(auditSet.Object);
        t.Context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(() =>
        {
            auditSet.Verify(s => s.Add(It.Is<AuditLog>(log =>
                log.Action == "ClassAssistant.ConversationDeleted" && log.EntityType == "AssistantConversation" &&
                log.EntityId == conversation.Id.ToString() && log.ActorUserId == AssistantTestContext.ActorId)), Times.Once);
            return 1;
        });
        var services = new ServiceCollection();
        services.AddLogging();
        services.AddApplicationServices();
        services.AddSingleton(t.Db);
        services.AddSingleton(t.CurrentUser);
        services.AddSingleton(t.Clock);
        using var provider = services.BuildServiceProvider();
        using var scope = provider.CreateScope();
        await scope.ServiceProvider.GetRequiredService<ISender>().Send(new DeleteClassAssistantConversationCommand(conversation.Id));

        Assert.Equal([untouched], t.Messages);
        t.MessageSet.Verify(s => s.RemoveRange(It.Is<IEnumerable<AssistantMessage>>(items => items.Count() == 2)), Times.Once);
        Assert.Null(conversation.Title);
        Assert.Null(conversation.CurrentDraftJson);
        Assert.Equal(t.Now, conversation.DeletedAt);
        Assert.Equal(t.Now, conversation.ContentPurgedAt);
        Assert.Equal(2, conversation.UserMessageCount);
        Assert.Equal(1, conversation.ThumbsUpCount);
        Assert.Null(otherConversation.DeletedAt);
        t.VerifySaves(Times.Once());
    }

    [Fact]
    public async Task Delete_WhenConversationChangedConcurrently_ThrowsConflictWithCode()
    {
        var t = new AssistantTestContext();
        var conversation = t.Conversation();
        t.Context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ThrowsAsync(new DbUpdateConcurrencyException());

        var error = await Assert.ThrowsAsync<ConflictException>(() => new DeleteClassAssistantConversationCommandHandler(t.Db, t.CurrentUser, t.Clock)
            .Handle(new DeleteClassAssistantConversationCommand(conversation.Id), default));

        Assert.Equal("ASSISTANT_CONVERSATION_CHANGED", error.Code);
    }

    [Fact]
    public async Task Delete_WhenNotOwner_ThrowsNotFoundAndPurgesNothing()
    {
        var t = new AssistantTestContext();
        var other = t.Conversation(userId: 99);
        t.Message(other, 1, AssistantMessageRole.User, AssistantMessageKind.Text, "a");

        await Assert.ThrowsAsync<NotFoundException>(() => new DeleteClassAssistantConversationCommandHandler(t.Db, t.CurrentUser, t.Clock)
            .Handle(new DeleteClassAssistantConversationCommand(other.Id), default));

        t.MessageSet.Verify(s => s.RemoveRange(It.IsAny<IEnumerable<AssistantMessage>>()), Times.Never);
        t.VerifySaves(Times.Never());
        Assert.Single(t.Messages);
    }

    [Fact]
    public async Task Delete_WhenAlreadyDeleted_ThrowsNotFound()
    {
        var t = new AssistantTestContext();
        var conversation = Seed(t, 1, 1, deleted: true, purged: true);

        await Assert.ThrowsAsync<NotFoundException>(() => new DeleteClassAssistantConversationCommandHandler(t.Db, t.CurrentUser, t.Clock)
            .Handle(new DeleteClassAssistantConversationCommand(conversation.Id), default));
    }

    [Fact]
    public void DeleteCommand_DeclaresAuditFields()
    {
        IAuditableCommand command = new DeleteClassAssistantConversationCommand(42);

        Assert.Equal("ClassAssistant.ConversationDeleted", command.AuditAction);
        Assert.Equal("AssistantConversation", command.AuditEntityType);
        Assert.Equal("42", command.AuditEntityId);
        Assert.Null(command.AuditDetails);
    }
}
