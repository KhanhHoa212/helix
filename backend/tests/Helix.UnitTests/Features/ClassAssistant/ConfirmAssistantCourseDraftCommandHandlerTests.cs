using System.Text.Json;
using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Features.ClassAssistant.Commands.ConfirmCourseDraft;
using Helix.Application.Features.ClassAssistant.Common;
using Helix.Application.Features.ClassAssistant.Drafts;
using Helix.Application.Features.ClassAssistant.DTOs;
using Helix.Application.Features.ClassAssistant.Replies;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Moq;

namespace Helix.UnitTests.Features.ClassAssistant;

public class ConfirmAssistantCourseDraftCommandHandlerTests
{
    private static ClassAssistantDraft CourseDraft() => ClassAssistantDraft.Empty with
    {
        Target = DraftTarget.Course,
        ProgramId = 1,
        NewCourseName = "  AI Basics  ",
        CourseLevel = CourseLevel.Beginner,
        CourseLevelText = "nhập môn",
        CourseGoal = "  Speak  ",
        CourseDescription = "About",
        StartDate = new DateOnly(2026, 12, 1),
        Slots = [new DraftSlot(DayOfWeek.Monday, new TimeOnly(19, 0), new TimeOnly(21, 0), null)],
        Capacity = 25
    };

    private static ConfirmAssistantCourseDraftCommandHandler Handler(AssistantTestContext t, AuditScope? audit = null) =>
        new(t.Db, t.CurrentUser, t.Clock, audit);

    private static ConfirmAssistantCourseDraftCommand Command(AssistantConversation conversation, string language = "vi") =>
        new(conversation.Id, conversation.UpdatedAt, language);

    [Fact]
    public async Task Handle_WhenCourseDraftComplete_CreatesActiveCourseAndAsksAboutClass()
    {
        var t = new AssistantTestContext();
        var audit = new AuditScope { Current = new AuditLog() };
        var conversation = t.Conversation(draft: CourseDraft());

        var result = await Handler(t, audit).Handle(Command(conversation), default);

        var created = Assert.Single(t.Courses, c => c.Id != 1);
        Assert.Equal(CourseStatus.Active, created.Status);
        Assert.Equal(1, created.ProgramId);
        Assert.Equal("AI Basics", created.Name);
        Assert.Equal("Speak", created.Goal);
        Assert.Equal("About", created.Description);
        Assert.Equal(CourseLevel.Beginner, created.Level);
        Assert.Equal(created.Id, result.CreatedId);
        Assert.Equal("AI Basics", result.Name);

        Assert.Equal(created.Id, conversation.CreatedCourseId);
        Assert.Equal(t.Now, conversation.CourseCreatedAt);
        Assert.Equal("AI Basics", conversation.Title);
        Assert.Equal(AssistantConversationStatus.Drafting, conversation.Status);
        Assert.Null(conversation.CreatedProgramId);

        var stored = ClassAssistantConversations.ReadDraft(conversation);
        Assert.Equal(DraftTarget.Class, stored.Awaiting);
        Assert.Equal(created.Id, stored.CourseId);
        Assert.Null(stored.NewCourseName);
        Assert.Null(stored.CourseLevel);
        Assert.Equal(1, stored.ProgramId);
        Assert.Equal(25, stored.Capacity);
        Assert.Equal(new DateOnly(2026, 12, 1), stored.StartDate);

        var message = Assert.Single(t.Messages);
        Assert.Equal(AssistantMessageKind.CourseCreated, message.Kind);
        Assert.Equal(AssistantMessageRole.System, message.Role);
        Assert.Equal("Đã tạo khóa AI Basics. Bạn có muốn tiếp tục tạo lớp cho khóa này không?", message.Content);
        var payload = JsonSerializer.Deserialize<CreatedItemPayloadDto>(message.PayloadJson!, ClassAssistantJson.Options)!;
        Assert.Equal(DraftTarget.Course, payload.Kind);
        Assert.Equal(created.Id, payload.Id);
        Assert.Equal(["continue", "finish"], payload.Choices.Select(c => c.Field));
        Assert.Equal(created.Id.ToString(), audit.Current!.EntityId);
    }

    [Fact]
    public async Task Handle_AddsCourseInsideTransaction()
    {
        var t = new AssistantTestContext();
        var conversation = t.Conversation(draft: CourseDraft());

        await Handler(t).Handle(Command(conversation), default);

        Assert.True(t.CourseAddedInsideTransaction);
    }

    [Fact]
    public async Task Handle_WhenProgramArchivedBeforeConfirm_ThrowsDraftInvalid()
    {
        var t = new AssistantTestContext();
        var conversation = t.Conversation(draft: CourseDraft());
        t.Program.Status = ProgramStatus.Archived;

        var error = await Assert.ThrowsAsync<ConflictException>(() => Handler(t).Handle(Command(conversation), default));

        Assert.Equal("ASSISTANT_DRAFT_INVALID", error.Code);
        Assert.Equal("Chương trình này đã hoàn thành hoặc đã lưu trữ nên không thể tạo khóa học trong đó.", error.Message);
        Assert.Single(t.Courses);
        Assert.Empty(t.Messages);
        t.VerifySaves(Times.Never());
    }

    [Fact]
    public async Task Handle_WhenProgramArchivedDuringConfirm_ThrowsDraftInvalidWithClosedReason()
    {
        var t = new AssistantTestContext();
        var conversation = t.Conversation(draft: CourseDraft());
        t.BeforeTransactionalWork = () => t.Program.Status = ProgramStatus.Archived;

        var error = await Assert.ThrowsAsync<ConflictException>(() => Handler(t).Handle(Command(conversation), default));

        Assert.Equal("ASSISTANT_DRAFT_INVALID", error.Code);
        Assert.Equal("Chương trình này đã hoàn thành hoặc đã lưu trữ nên không thể tạo khóa học trong đó.", error.Message);
        Assert.Single(t.Courses);
        Assert.Empty(t.Messages);
    }

    [Fact]
    public async Task Handle_WhenProgramDeletedBeforeConfirm_ThrowsDraftInvalid()
    {
        var t = new AssistantTestContext();
        var conversation = t.Conversation(draft: CourseDraft());
        t.Programs.Clear();

        var error = await Assert.ThrowsAsync<ConflictException>(() => Handler(t).Handle(Command(conversation), default));

        Assert.Equal("ASSISTANT_DRAFT_INVALID", error.Code);
        Assert.Equal("Mình không tìm thấy chương trình đang mở.", error.Message);
        Assert.Single(t.Courses);
        t.VerifySaves(Times.Never());
    }

    [Fact]
    public async Task Handle_WhenProgramDeletedDuringConfirm_ThrowsDraftInvalidNotNotFound()
    {
        var t = new AssistantTestContext();
        var conversation = t.Conversation(draft: CourseDraft());
        t.BeforeTransactionalWork = () => t.Programs.Clear();

        var error = await Assert.ThrowsAsync<ConflictException>(() => Handler(t).Handle(Command(conversation), default));

        Assert.Equal("ASSISTANT_DRAFT_INVALID", error.Code);
        Assert.Equal("Mình không tìm thấy chương trình đang mở.", error.Message);
        Assert.Single(t.Courses);
        Assert.Empty(t.Messages);
    }

    [Fact]
    public async Task Handle_WhenConversationAlreadyCreatedCourse_ThrowsDraftInvalidAndSavesNothing()
    {
        var t = new AssistantTestContext();
        var conversation = t.Conversation(draft: CourseDraft());
        conversation.CourseCreatedAt = t.Now;
        conversation.CreatedCourseId = 1;

        var error = await Assert.ThrowsAsync<ConflictException>(() => Handler(t).Handle(Command(conversation, "en"), default));

        Assert.Equal("ASSISTANT_DRAFT_INVALID", error.Code);
        Assert.Equal("This conversation already created a course. Press + New to create another.", error.Message);
        Assert.Single(t.Courses);
        Assert.Empty(t.Messages);
        t.VerifySaves(Times.Never());
    }

    [Fact]
    public async Task Handle_WhenDraftIsAwaitingAnswer_ThrowsDraftInvalidAndSavesNothing()
    {
        var t = new AssistantTestContext();
        var conversation = t.Conversation(draft: CourseDraft() with { Awaiting = DraftTarget.Class });

        var error = await Assert.ThrowsAsync<ConflictException>(() => Handler(t).Handle(Command(conversation), default));

        Assert.Equal("ASSISTANT_DRAFT_INVALID", error.Code);
        Assert.Single(t.Courses);
        t.VerifySaves(Times.Never());
    }

    [Theory]
    [InlineData(DraftTarget.Class)]
    [InlineData(DraftTarget.Program)]
    public async Task Handle_WhenTargetIsNotCourse_ThrowsDraftInvalid(DraftTarget target)
    {
        var t = new AssistantTestContext();
        var conversation = t.Conversation(draft: CourseDraft() with { Target = target });

        var error = await Assert.ThrowsAsync<ConflictException>(() => Handler(t).Handle(Command(conversation), default));

        Assert.Equal("ASSISTANT_DRAFT_INVALID", error.Code);
        Assert.Single(t.Courses);
    }

    [Fact]
    public async Task Handle_WhenLevelMissing_ThrowsDraftInvalidWithReason()
    {
        var t = new AssistantTestContext();
        var conversation = t.Conversation(draft: CourseDraft() with { CourseLevel = null });

        var error = await Assert.ThrowsAsync<ConflictException>(() => Handler(t).Handle(Command(conversation), default));

        Assert.Equal("Bản nháp còn thiếu: Trình độ.", error.Message);
    }

    [Fact]
    public async Task Handle_WhenVersionStale_ThrowsChanged()
    {
        var t = new AssistantTestContext();
        var conversation = t.Conversation(draft: CourseDraft());
        var stale = new ConfirmAssistantCourseDraftCommand(conversation.Id, conversation.UpdatedAt.AddSeconds(-5), "vi");

        var error = await Assert.ThrowsAsync<ConflictException>(() => Handler(t).Handle(stale, default));

        Assert.Equal("ASSISTANT_CONVERSATION_CHANGED", error.Code);
    }

    [Fact]
    public async Task Handle_WhenCallerIsNotAdminOrCoordinator_ThrowsForbidden()
    {
        var t = new AssistantTestContext(UserRole.Student);
        var conversation = t.Conversation(draft: CourseDraft());

        await Assert.ThrowsAsync<ForbiddenAccessException>(() => Handler(t).Handle(Command(conversation), default));
    }

    [Fact]
    public void Command_DeclaresCourseCreatedAudit()
    {
        var command = new ConfirmAssistantCourseDraftCommand(7, DateTimeOffset.UnixEpoch, "vi");

        Assert.Equal("Course.Created", command.AuditAction);
        Assert.Equal("Course", command.AuditEntityType);
        Assert.Null(command.AuditEntityId);
        Assert.Equal("Created via AI assistant, conversation #7.", command.AuditDetails);
    }
}
