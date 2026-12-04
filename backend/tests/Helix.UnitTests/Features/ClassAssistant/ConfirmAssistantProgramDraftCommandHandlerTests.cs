using System.Text.Json;
using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Features.ClassAssistant.Commands.ConfirmProgramDraft;
using Helix.Application.Features.ClassAssistant.Common;
using Helix.Application.Features.ClassAssistant.Drafts;
using Helix.Application.Features.ClassAssistant.DTOs;
using Helix.Application.Features.ClassAssistant.Replies;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;
using Moq;

namespace Helix.UnitTests.Features.ClassAssistant;

public class ConfirmAssistantProgramDraftCommandHandlerTests
{
    private static ClassAssistantDraft ProgramDraft() => ClassAssistantDraft.Empty with
    {
        Target = DraftTarget.Program,
        NewProgramName = "  Hope 2027  ",
        ProgramStartDate = new DateOnly(2027, 1, 1),
        ProgramEndDate = new DateOnly(2027, 6, 30),
        ProgramDescription = "About",
        Slots = [new DraftSlot(DayOfWeek.Monday, new TimeOnly(19, 0), new TimeOnly(21, 0), null)],
        Capacity = 25
    };

    private static ConfirmAssistantProgramDraftCommandHandler Handler(AssistantTestContext t, AuditScope? audit = null) =>
        new(t.Db, t.CurrentUser, t.Clock, audit);

    private static ConfirmAssistantProgramDraftCommand Command(AssistantConversation conversation, string language = "vi") =>
        new(conversation.Id, conversation.UpdatedAt, language);

    [Fact]
    public async Task Handle_WhenProgramDraftComplete_CreatesOneActiveProgramAndAsksAboutCourse()
    {
        var t = new AssistantTestContext();
        var audit = new AuditScope { Current = new AuditLog() };
        var conversation = t.Conversation(draft: ProgramDraft());

        var result = await Handler(t, audit).Handle(Command(conversation), default);

        var created = Assert.Single(t.Programs, p => p.Id != 1);
        Assert.Equal(ProgramStatus.Active, created.Status);
        Assert.Equal(AssistantTestContext.ActorId, created.CoordinatorId);
        Assert.Equal("Hope 2027", created.Name);
        Assert.Equal("About", created.Description);
        Assert.Equal(new DateOnly(2027, 1, 1), created.StartDate);
        Assert.Equal(result.CreatedId, created.Id);
        Assert.Equal("Hope 2027", result.Name);

        Assert.Equal(created.Id, conversation.CreatedProgramId);
        Assert.Equal(t.Now, conversation.ProgramCreatedAt);
        Assert.Equal("Hope 2027", conversation.Title);
        Assert.Equal(t.Now, conversation.LastMessageAt);
        Assert.Equal(AssistantConversationStatus.Drafting, conversation.Status);
        Assert.Null(conversation.CreatedCourseId);
        Assert.Null(conversation.ClassCreatedAt);

        var stored = ClassAssistantConversations.ReadDraft(conversation);
        Assert.Equal(DraftTarget.Course, stored.Awaiting);
        Assert.Equal(created.Id, stored.ProgramId);
        Assert.Null(stored.NewProgramName);
        Assert.Null(stored.ProgramStartDate);
        Assert.Equal(25, stored.Capacity);
        Assert.Equal(DayOfWeek.Monday, Assert.Single(stored.Slots!).Day);

        var message = Assert.Single(t.Messages);
        Assert.Equal(AssistantMessageRole.System, message.Role);
        Assert.Equal(AssistantMessageKind.ProgramCreated, message.Kind);
        Assert.Equal(t.Now, message.CreatedAt);
        Assert.Equal("Đã tạo chương trình Hope 2027. Bạn có muốn tạo khóa học cho chương trình này không?", message.Content);
        var payload = JsonSerializer.Deserialize<CreatedItemPayloadDto>(message.PayloadJson!, ClassAssistantJson.Options)!;
        Assert.Equal(DraftTarget.Program, payload.Kind);
        Assert.Equal(created.Id, payload.Id);
        Assert.Equal(["continue", "finish"], payload.Choices.Select(c => c.Field));
        Assert.Equal(message.Content, result.SystemMessage.Content);
        Assert.Equal(created.Id, result.SystemMessage.CreatedItem!.Id);
        Assert.Equal(conversation.UpdatedAt, result.Version);
        Assert.Equal(created.Id.ToString(), audit.Current!.EntityId);
        Assert.Equal(0, conversation.AssistantMessageCount);
        Assert.Equal(0, conversation.UserMessageCount);
    }

    [Fact]
    public async Task Handle_WhenProgramDraftCompleteInEnglish_WritesEnglishQuestion()
    {
        var t = new AssistantTestContext();
        var conversation = t.Conversation(draft: ProgramDraft());

        await Handler(t).Handle(Command(conversation, "en"), default);

        Assert.Equal("Created program Hope 2027. Do you want to create a course in this program?", Assert.Single(t.Messages).Content);
    }

    [Fact]
    public async Task Handle_AddsProgramInsideTransaction()
    {
        var t = new AssistantTestContext();
        var conversation = t.Conversation(draft: ProgramDraft());

        await Handler(t).Handle(Command(conversation), default);

        Assert.True(t.ProgramAddedInsideTransaction);
    }

    [Fact]
    public async Task Handle_WhenConversationAlreadyCreatedProgram_ThrowsDraftInvalidAndSavesNothing()
    {
        var t = new AssistantTestContext();
        var conversation = t.Conversation(draft: ProgramDraft());
        conversation.ProgramCreatedAt = t.Now;
        conversation.CreatedProgramId = 1;

        var error = await Assert.ThrowsAsync<ConflictException>(() => Handler(t).Handle(Command(conversation), default));

        Assert.Equal("ASSISTANT_DRAFT_INVALID", error.Code);
        Assert.Equal("Cuộc trò chuyện này đã tạo một chương trình. Bấm + Mới để tạo chương trình khác.", error.Message);
        Assert.Single(t.Programs);
        Assert.Empty(t.Messages);
        t.VerifySaves(Times.Never());
    }

    [Fact]
    public async Task Handle_WhenDraftIsAwaitingAnswer_ThrowsDraftInvalidAndSavesNothing()
    {
        var t = new AssistantTestContext();
        var conversation = t.Conversation(draft: ProgramDraft() with { Awaiting = DraftTarget.Course });

        var error = await Assert.ThrowsAsync<ConflictException>(() => Handler(t).Handle(Command(conversation), default));

        Assert.Equal("ASSISTANT_DRAFT_INVALID", error.Code);
        Assert.Equal(ClassAssistantReplyComposer.WrongStep("vi"), error.Message);
        Assert.Single(t.Programs);
        Assert.Empty(t.Messages);
        t.VerifySaves(Times.Never());
    }

    [Theory]
    [InlineData(DraftTarget.Class)]
    [InlineData(DraftTarget.Course)]
    public async Task Handle_WhenTargetIsNotProgram_ThrowsDraftInvalid(DraftTarget target)
    {
        var t = new AssistantTestContext();
        var conversation = t.Conversation(draft: ProgramDraft() with { Target = target });

        var error = await Assert.ThrowsAsync<ConflictException>(() => Handler(t).Handle(Command(conversation), default));

        Assert.Equal("ASSISTANT_DRAFT_INVALID", error.Code);
        Assert.Single(t.Programs);
        t.VerifySaves(Times.Never());
    }

    [Fact]
    public async Task Handle_WhenVersionStale_ThrowsChanged()
    {
        var t = new AssistantTestContext();
        var conversation = t.Conversation(draft: ProgramDraft());
        var stale = new ConfirmAssistantProgramDraftCommand(conversation.Id, conversation.UpdatedAt.AddSeconds(-5), "vi");

        var error = await Assert.ThrowsAsync<ConflictException>(() => Handler(t).Handle(stale, default));

        Assert.Equal("ASSISTANT_CONVERSATION_CHANGED", error.Code);
        Assert.Single(t.Programs);
    }

    [Fact]
    public async Task Handle_WhenAnotherRequestChangedTheVersionInsideTheTransaction_ThrowsChanged()
    {
        var t = new AssistantTestContext();
        var conversation = t.Conversation(draft: ProgramDraft());
        t.BeforeTransactionalWork = () => conversation.UpdatedAt = conversation.UpdatedAt.AddSeconds(1);

        var error = await Assert.ThrowsAsync<ConflictException>(() => Handler(t).Handle(Command(conversation), default));

        Assert.Equal("ASSISTANT_CONVERSATION_CHANGED", error.Code);
        Assert.Single(t.Programs);
    }

    [Fact]
    public async Task Handle_WhenSaveHitsAConcurrencyConflict_ThrowsChanged()
    {
        var t = new AssistantTestContext();
        var conversation = t.Conversation(draft: ProgramDraft());
        t.Context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ThrowsAsync(new DbUpdateConcurrencyException());

        var error = await Assert.ThrowsAsync<ConflictException>(() => Handler(t).Handle(Command(conversation), default));

        Assert.Equal("ASSISTANT_CONVERSATION_CHANGED", error.Code);
    }

    [Fact]
    public async Task Handle_WhenConversationFinished_ThrowsCompleted()
    {
        var t = new AssistantTestContext();
        var conversation = t.Conversation(status: AssistantConversationStatus.Completed, draft: ProgramDraft());

        var error = await Assert.ThrowsAsync<ConflictException>(() => Handler(t).Handle(Command(conversation), default));

        Assert.Equal("ASSISTANT_CONVERSATION_COMPLETED", error.Code);
        Assert.Equal("This conversation has ended.", error.Message);
    }

    [Fact]
    public async Task Handle_WhenDraftIncomplete_ThrowsDraftInvalidWithReason()
    {
        var t = new AssistantTestContext();
        var conversation = t.Conversation(draft: ProgramDraft() with { ProgramEndDate = null });

        var error = await Assert.ThrowsAsync<ConflictException>(() => Handler(t).Handle(Command(conversation), default));

        Assert.Equal("ASSISTANT_DRAFT_INVALID", error.Code);
        Assert.Equal("Bản nháp còn thiếu: Thời gian chương trình.", error.Message);
        Assert.Single(t.Programs);
    }

    [Fact]
    public async Task Handle_WhenDraftHasABlockingProblem_ThrowsDraftInvalidWithTheProblem()
    {
        var t = new AssistantTestContext();
        var conversation = t.Conversation(draft: ProgramDraft() with { ProgramEndDate = new DateOnly(2026, 12, 31) });

        var error = await Assert.ThrowsAsync<ConflictException>(() => Handler(t).Handle(Command(conversation), default));

        Assert.Equal("ASSISTANT_DRAFT_INVALID", error.Code);
        Assert.Equal("Ngày kết thúc của chương trình không được trước ngày bắt đầu.", error.Message);
    }

    [Fact]
    public async Task Handle_WhenAdminConfirms_LeavesCoordinatorEmpty()
    {
        var t = new AssistantTestContext(UserRole.Admin);
        var conversation = t.Conversation(draft: ProgramDraft());

        await Handler(t).Handle(Command(conversation), default);

        Assert.Null(Assert.Single(t.Programs, p => p.Id != 1).CoordinatorId);
    }

    [Fact]
    public async Task Handle_WhenCallerIsNotAdminOrCoordinator_ThrowsForbidden()
    {
        var t = new AssistantTestContext(UserRole.Mentor);
        var conversation = t.Conversation(draft: ProgramDraft());

        await Assert.ThrowsAsync<ForbiddenAccessException>(() => Handler(t).Handle(Command(conversation), default));
        Assert.Single(t.Programs);
    }

    [Fact]
    public async Task Handle_WhenNotOwner_ThrowsNotFound()
    {
        var t = new AssistantTestContext();
        var other = t.Conversation(userId: 99, draft: ProgramDraft());

        await Assert.ThrowsAsync<NotFoundException>(() => Handler(t).Handle(Command(other), default));
    }

    [Fact]
    public void Command_DeclaresProgramCreatedAudit()
    {
        var command = new ConfirmAssistantProgramDraftCommand(7, DateTimeOffset.UnixEpoch, "vi");

        Assert.Equal("Program.Created", command.AuditAction);
        Assert.Equal("Program", command.AuditEntityType);
        Assert.Null(command.AuditEntityId);
        Assert.Equal("Created via AI assistant, conversation #7.", command.AuditDetails);
    }
}
