using Helix.Application.Common.Exceptions;
using Helix.Application.Features.ClassAssistant.Commands.UpdateDraft;
using Helix.Application.Features.ClassAssistant.Common;
using Helix.Application.Features.ClassAssistant.Drafts;
using Helix.Application.Features.ClassAssistant.DTOs;
using Helix.Application.Features.ClassAssistant.Replies;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Moq;

namespace Helix.UnitTests.Features.ClassAssistant;

public class UpdateClassAssistantDraftCommandHandlerTests
{
    private static ClassAssistantDraftEdit Edit(
        long? courseId = null, string? name = null, DateOnly? start = null, DateOnly? end = null,
        IReadOnlyList<ClassAssistantSlotDto>? slots = null, long? mentorId = null, bool? mentorDeferred = null,
        int? capacity = null, bool reaskCourse = false, bool reaskMentor = false, string? applySlot = null) =>
        new(courseId, name, start, end, slots, mentorId, mentorDeferred, capacity, reaskCourse, reaskMentor, applySlot);

    private static UpdateClassAssistantDraftCommandHandler Handler(AssistantTestContext t) =>
        new(t.Db, t.CurrentUser, t.Clock);

    private static UpdateClassAssistantDraftCommand Command(AssistantConversation conversation, ClassAssistantDraftEdit edit,
        string language = "vi") => new(conversation.Id, conversation.UpdatedAt, language, edit);

    [Fact]
    public async Task Handle_WithStaleVersion_ThrowsConflict()
    {
        var t = new AssistantTestContext();
        var conversation = t.Conversation(draft: AssistantTestContext.CompleteDraft());
        var stale = new UpdateClassAssistantDraftCommand(conversation.Id, conversation.UpdatedAt.AddMinutes(-1), "vi", Edit(name: "X"));

        var error = await Assert.ThrowsAsync<ConflictException>(() => Handler(t).Handle(stale, default));

        Assert.Equal("ASSISTANT_CONVERSATION_CHANGED", error.Code);
        t.VerifySaves(Times.Never());
    }

    [Fact]
    public async Task Handle_WithNewName_SavesDraftEditMessageAndKeepsOtherFields()
    {
        var t = new AssistantTestContext();
        var conversation = t.Conversation(draft: AssistantTestContext.CompleteDraft());

        var result = await Handler(t).Handle(Command(conversation, Edit(name: "B1 Gold")), default);

        var message = Assert.Single(t.Messages);
        Assert.Equal(AssistantMessageRole.User, message.Role);
        Assert.Equal(AssistantMessageKind.DraftEdit, message.Kind);
        Assert.Equal(t.Now, message.CreatedAt);
        Assert.Equal("Đã sửa: Tên lớp → B1 Gold", message.Content);
        Assert.Equal(message.Content, result.EditMessage!.Content);
        var stored = ClassAssistantConversations.ReadDraft(conversation);
        Assert.Equal("B1 Gold", stored.Name);
        Assert.False(stored.NameIsTemplate);
        Assert.Equal(1, stored.CourseId);
        Assert.Equal(3, stored.Slots!.Count);
        Assert.Equal(t.Now, conversation.LastMessageAt);
        t.VerifySaves(Times.Once());
    }

    [Fact]
    public async Task Handle_WhenNoFieldChanged_ReturnsNullMessageWithoutSaving()
    {
        var t = new AssistantTestContext();
        var conversation = t.Conversation(draft: AssistantTestContext.CompleteDraft() with { Name = "B1 Gold", NameIsTemplate = false });
        var lastMessageAt = conversation.LastMessageAt;

        var result = await Handler(t).Handle(Command(conversation, Edit(name: "B1 Gold")), default);

        Assert.Null(result.EditMessage);
        Assert.Equal(conversation.UpdatedAt, result.Version);
        Assert.Equal(lastMessageAt, conversation.LastMessageAt);
        Assert.Empty(t.Messages);
        t.VerifySaves(Times.Never());
    }

    [Fact]
    public async Task Handle_InEnglish_FormatsEnglishDraftEditSummary()
    {
        var t = new AssistantTestContext();
        var conversation = t.Conversation(draft: AssistantTestContext.CompleteDraft());

        var result = await Handler(t).Handle(Command(conversation, Edit(name: "B1 Gold"), "en"), default);

        Assert.Equal("Updated: Class name → B1 Gold", result.EditMessage!.Content);
    }

    [Fact]
    public async Task Handle_WhenChoosingMentorLater_ClearsMentorAndAllowsConfirm()
    {
        var t = new AssistantTestContext();
        t.AddMentor(21, "Mentor A");
        var conversation = t.Conversation(draft: AssistantTestContext.CompleteDraft() with { MentorDeferred = false, MentorId = 21 });

        var result = await Handler(t).Handle(Command(conversation, Edit(mentorDeferred: true)), default);

        var stored = ClassAssistantConversations.ReadDraft(conversation);
        Assert.Null(stored.MentorId);
        Assert.True(stored.MentorDeferred);
        Assert.True(result.EditMessage!.Payload!.CanConfirm);
    }

    [Fact]
    public async Task Handle_DoesNotCountTowardMessageLimit()
    {
        var t = new AssistantTestContext();
        var conversation = t.Conversation(draft: AssistantTestContext.CompleteDraft(), userMessages: 7);

        await Handler(t).Handle(Command(conversation, Edit(capacity: 25)), default);

        Assert.Equal(7, conversation.UserMessageCount);
    }

    [Fact]
    public async Task Handle_WhenConversationCompleted_ThrowsConflict()
    {
        var t = new AssistantTestContext();
        var conversation = t.Conversation(status: AssistantConversationStatus.Completed, draft: AssistantTestContext.CompleteDraft());

        var error = await Assert.ThrowsAsync<ConflictException>(() => Handler(t).Handle(Command(conversation, Edit(name: "X")), default));

        Assert.Equal("ASSISTANT_CONVERSATION_COMPLETED", error.Code);
    }

    [Fact]
    public async Task Handle_WhenNotOwner_ThrowsNotFound()
    {
        var t = new AssistantTestContext();
        var other = t.Conversation(userId: 99, draft: AssistantTestContext.CompleteDraft());

        await Assert.ThrowsAsync<NotFoundException>(() => Handler(t).Handle(Command(other, Edit(name: "X")), default));
    }

    [Fact]
    public async Task Handle_WhenCallerIsNotAdminOrCoordinator_ThrowsForbidden()
    {
        var t = new AssistantTestContext(UserRole.Mentor);
        var conversation = t.Conversation(draft: AssistantTestContext.CompleteDraft());

        await Assert.ThrowsAsync<ForbiddenAccessException>(() => Handler(t).Handle(Command(conversation, Edit(name: "X")), default));
    }

    [Fact]
    public async Task Handle_WhenNameIsBlank_RevertsToTemplateName()
    {
        var t = new AssistantTestContext();
        t.Classes.Add(new Class { Id = 1, CourseId = 1, Name = "IELTS B1 - Lớp 01" });
        var conversation = t.Conversation(draft: AssistantTestContext.CompleteDraft() with { Name = "B1 Gold", NameIsTemplate = false });

        var result = await Handler(t).Handle(Command(conversation, Edit(name: "  ")), default);

        Assert.Equal("IELTS B1 - Lớp 02", result.EditMessage!.Payload!.Draft.Name);
        Assert.True(result.EditMessage.Payload.Draft.NameIsTemplate);
    }

    [Fact]
    public async Task Handle_WhenBlankNameOnDeferredName_ReturnsNullMessageWithoutSaving()
    {
        var t = new AssistantTestContext();
        var conversation = t.Conversation(draft: AssistantTestContext.CompleteDraft() with
        {
            Name = null, NameIsTemplate = false, NameDeferred = true
        });

        var result = await Handler(t).Handle(Command(conversation, Edit(name: "  ")), default);

        Assert.Null(result.EditMessage);
        Assert.Empty(t.Messages);
        t.VerifySaves(Times.Never());
    }

    [Fact]
    public async Task Handle_WhenBlankNameBeforeACourseIsChosen_ReturnsNullMessageWithoutSaving()
    {
        var t = new AssistantTestContext();
        var conversation = t.Conversation(draft: ClassAssistantDraft.Empty);

        var result = await Handler(t).Handle(Command(conversation, Edit(name: "")), default);

        Assert.Null(result.EditMessage);
        t.VerifySaves(Times.Never());
    }

    [Fact]
    public async Task Handle_WhenReaskCourse_ClearsTemplateName()
    {
        var t = new AssistantTestContext();
        var conversation = t.Conversation(draft: AssistantTestContext.CompleteDraft());

        var result = await Handler(t).Handle(Command(conversation, Edit(reaskCourse: true)), default);

        Assert.Null(result.EditMessage!.Payload!.Draft.Name);
        Assert.Null(ClassAssistantConversations.ReadDraft(conversation).Name);
    }

    [Fact]
    public async Task Handle_WhenReaskCourse_ReturnsCourseChoicesWithoutCallingAi()
    {
        var t = new AssistantTestContext();
        var conversation = t.Conversation(draft: AssistantTestContext.CompleteDraft());

        var result = await Handler(t).Handle(Command(conversation, Edit(reaskCourse: true)), default);

        var payload = result.EditMessage!.Payload!;
        Assert.Contains(DraftField.Course, payload.Missing);
        Assert.Contains(payload.Choices, c => c.Field == "course");
        Assert.Null(ClassAssistantConversations.ReadDraft(conversation).CourseId);
    }

    [Fact]
    public async Task Handle_WhenReaskMentor_ReturnsFreeMentorChoicesWithoutCallingAi()
    {
        var t = new AssistantTestContext();
        for (var i = 1; i <= 7; i++) t.AddMentor(20 + i, $"Mentor {i}");
        var conversation = t.Conversation(draft: AssistantTestContext.CompleteDraft() with
        {
            MentorDeferred = false, MentorId = 21, MentorAsked = true
        });

        var result = await Handler(t).Handle(Command(conversation, Edit(reaskMentor: true)), default);

        var payload = result.EditMessage!.Payload!;
        Assert.True(payload.AskMentor);
        Assert.Equal(5, payload.Choices.Count(c => c.Field == "mentor"));
        Assert.Single(payload.Choices, c => c.Field == "mentorLater");
        Assert.Null(ClassAssistantConversations.ReadDraft(conversation).MentorId);
    }

    [Fact]
    public async Task Handle_WhenScheduleEdited_ResetsMentorAsked()
    {
        var t = new AssistantTestContext();
        t.AddMentor(21, "Mentor A");
        var conversation = t.Conversation(draft: AssistantTestContext.CompleteDraft() with { MentorDeferred = false, MentorAsked = true });
        var tuesday = new[] { new ClassAssistantSlotDto(DayOfWeek.Tuesday, new TimeOnly(19, 0), new TimeOnly(21, 0)) };

        var result = await Handler(t).Handle(Command(conversation, Edit(slots: tuesday)), default);

        Assert.True(result.EditMessage!.Payload!.AskMentor);
        Assert.Contains(result.EditMessage.Payload.Choices, c => c.Field == "mentor");
    }

    [Fact]
    public async Task Handle_WhenEvaluationAsksMentor_StoresMentorAskedFlag()
    {
        var t = new AssistantTestContext();
        t.AddMentor(21, "Mentor A");
        var conversation = t.Conversation(draft: AssistantTestContext.CompleteDraft() with { MentorDeferred = false, MentorAsked = false });

        await Handler(t).Handle(Command(conversation, Edit(capacity: 25)), default);

        Assert.True(ClassAssistantConversations.ReadDraft(conversation).MentorAsked);
    }

    [Fact]
    public async Task Handle_WhenApplySlot_FillsMissingAndMismatchedTimes()
    {
        var t = new AssistantTestContext();
        t.SetTimetable(("19:00", "21:00"));
        var conversation = t.Conversation(draft: AssistantTestContext.CompleteDraft() with
        {
            Slots =
            [
                new DraftSlot(DayOfWeek.Monday, null, null, null),
                new DraftSlot(DayOfWeek.Wednesday, new TimeOnly(19, 0), new TimeOnly(20, 30), null),
                new DraftSlot(DayOfWeek.Friday, new TimeOnly(19, 0), new TimeOnly(21, 0), null)
            ]
        });

        var result = await Handler(t).Handle(Command(conversation, Edit(applySlot: "19:00-21:00")), default);

        var stored = ClassAssistantConversations.ReadDraft(conversation);
        Assert.All(stored.Slots!, slot =>
        {
            Assert.Equal(new TimeOnly(19, 0), slot.Start);
            Assert.Equal(new TimeOnly(21, 0), slot.End);
        });
        Assert.DoesNotContain(DraftField.Schedule, result.EditMessage!.Payload!.Missing);
    }

    [Fact]
    public async Task Handle_WhenApplySlotAndTimetableNotConfigured_OnlyFillsMissingTimes()
    {
        var t = new AssistantTestContext();
        var conversation = t.Conversation(draft: AssistantTestContext.CompleteDraft() with
        {
            Slots =
            [
                new DraftSlot(DayOfWeek.Monday, null, null, null),
                new DraftSlot(DayOfWeek.Wednesday, new TimeOnly(19, 0), new TimeOnly(20, 30), null)
            ]
        });

        await Handler(t).Handle(Command(conversation, Edit(applySlot: "19:00-21:00")), default);

        var stored = ClassAssistantConversations.ReadDraft(conversation);
        Assert.Equal(new TimeOnly(21, 0), stored.Slots!.Single(s => s.Day == DayOfWeek.Monday).End);
        Assert.Equal(new TimeOnly(20, 30), stored.Slots!.Single(s => s.Day == DayOfWeek.Wednesday).End);
    }

    [Fact]
    public async Task Handle_WhenChoosingCourse_SetsCourseAndClearsText()
    {
        var t = new AssistantTestContext();
        var conversation = t.Conversation(draft: ClassAssistantDraft.Empty with { CourseText = "ielts" });

        var result = await Handler(t).Handle(Command(conversation, Edit(courseId: 1)), default);

        var stored = ClassAssistantConversations.ReadDraft(conversation);
        Assert.Equal(1, stored.CourseId);
        Assert.Null(stored.CourseText);
        Assert.Equal("Đã sửa: Khóa học → IELTS B1", result.EditMessage!.Content);
    }

    [Fact]
    public async Task Handle_WhenChosenCourseProgramHasNoDates_EditMessageExplainsWhy()
    {
        var t = new AssistantTestContext();
        t.Program.StartDate = null;
        t.Program.EndDate = null;
        var conversation = t.Conversation(draft: ClassAssistantDraft.Empty);

        var result = await Handler(t).Handle(Command(conversation, Edit(courseId: 1)), default);

        var payload = result.EditMessage!.Payload!;
        var notice = Assert.Single(payload.Notices!, n => n.Blocking);
        Assert.Contains("Hope 2026", notice.Text);
        Assert.False(payload.CanConfirm);
    }

    private static ClassAssistantDraft AwaitingCourse() => AssistantTestContext.CompleteDraft() with
    {
        CourseId = null, Name = null, NameIsTemplate = false, Target = DraftTarget.Program, Awaiting = DraftTarget.Course, ProgramId = 1
    };

    [Fact]
    public async Task Handle_WhenContinueNext_MovesToCourseAndAddsTemplateReply()
    {
        var t = new AssistantTestContext();
        var conversation = t.Conversation(draft: AwaitingCourse());
        conversation.UserMessageCount = 3;
        conversation.AssistantMessageCount = 2;

        var result = await Handler(t).Handle(Command(conversation, Edit() with { ContinueNext = true }), default);

        var stored = ClassAssistantConversations.ReadDraft(conversation);
        Assert.Equal(DraftTarget.Course, stored.Target);
        Assert.Null(stored.Awaiting);
        Assert.Equal(1, stored.ProgramId);
        Assert.Equal("Đã sửa: Chuyển sang → tạo khóa học", result.EditMessage!.Content);
        var reply = result.AssistantMessage!;
        Assert.Equal(AssistantMessageRole.Assistant, reply.Role);
        Assert.Equal(AssistantMessageKind.Text, reply.Kind);
        Assert.Contains("Khóa này trình độ nào?", reply.Content);
        Assert.Equal(DraftTarget.Course, reply.Payload!.Target);
        Assert.Equal(3, conversation.UserMessageCount);
        Assert.Equal(2, conversation.AssistantMessageCount);
        Assert.Equal(2, t.Messages.Count);
        t.VerifySaves(Times.Once());
    }

    [Fact]
    public async Task Handle_WhenFinish_CompletesConversation()
    {
        var t = new AssistantTestContext();
        var conversation = t.Conversation(draft: AwaitingCourse());

        var result = await Handler(t).Handle(Command(conversation, Edit() with { Finish = true }), default);

        Assert.Equal(AssistantConversationStatus.Completed, conversation.Status);
        Assert.Null(ClassAssistantConversations.ReadDraft(conversation).Awaiting);
        Assert.Equal("Không tạo thêm", result.EditMessage!.Content);
        Assert.Null(result.EditMessage.Payload);
        Assert.Null(result.AssistantMessage);
        Assert.Null(conversation.CreatedClassId);
        t.VerifySaves(Times.Once());
    }

    [Fact]
    public async Task Handle_WhenFinishInEnglish_UsesEnglishLine()
    {
        var t = new AssistantTestContext();
        var conversation = t.Conversation(draft: AwaitingCourse());

        var result = await Handler(t).Handle(Command(conversation, Edit() with { Finish = true }, "en"), default);

        Assert.Equal("Nothing more", result.EditMessage!.Content);
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task Handle_WhenContinueWithoutAwaiting_ThrowsDraftInvalid(bool continueNext)
    {
        var t = new AssistantTestContext();
        var conversation = t.Conversation(draft: AssistantTestContext.CompleteDraft());
        var edit = Edit() with { ContinueNext = continueNext, Finish = !continueNext };

        var error = await Assert.ThrowsAsync<ConflictException>(() => Handler(t).Handle(Command(conversation, edit), default));

        Assert.Equal("ASSISTANT_DRAFT_INVALID", error.Code);
        Assert.Equal("Bản nháp đã sang bước khác. Mở lại cuộc trò chuyện rồi thử lại.", error.Message);
        t.VerifySaves(Times.Never());
    }

    [Fact]
    public async Task Handle_WhenEditingWhileAwaiting_ThrowsDraftInvalid()
    {
        var t = new AssistantTestContext();
        var conversation = t.Conversation(draft: AwaitingCourse());

        var error = await Assert.ThrowsAsync<ConflictException>(
            () => Handler(t).Handle(Command(conversation, Edit() with { NewCourseName = "AI" }), default));

        Assert.Equal("ASSISTANT_DRAFT_INVALID", error.Code);
        t.VerifySaves(Times.Never());
    }

    [Fact]
    public async Task Handle_WhenCreateCourseFromClassDraft_KeepsClassFields()
    {
        var t = new AssistantTestContext();
        var conversation = t.Conversation(draft: AssistantTestContext.CompleteDraft() with { CourseId = null, CourseText = "ai co ban" });

        var result = await Handler(t).Handle(Command(conversation, Edit() with { CreateCourse = "AI co ban" }), default);

        var stored = ClassAssistantConversations.ReadDraft(conversation);
        Assert.Equal(DraftTarget.Course, stored.Target);
        Assert.Equal("AI co ban", stored.NewCourseName);
        Assert.Null(stored.CourseText);
        Assert.Equal(new DateOnly(2026, 12, 1), stored.StartDate);
        Assert.Equal(3, stored.Slots!.Count);
        Assert.True(stored.MentorDeferred);
        Assert.Contains("Tên khóa → AI co ban", result.EditMessage!.Content);
        Assert.Contains("Chuyển sang → tạo khóa học", result.EditMessage.Content);
        Assert.NotNull(result.AssistantMessage);
    }

    [Fact]
    public async Task Handle_WhenCreateProgramAfterProgramCreated_ThrowsDraftInvalid()
    {
        var t = new AssistantTestContext();
        var conversation = t.Conversation(draft: ClassAssistantDraft.Empty with { Target = DraftTarget.Course, ProgramCreated = true });

        var error = await Assert.ThrowsAsync<ConflictException>(
            () => Handler(t).Handle(Command(conversation, Edit() with { CreateProgram = "Hope 2028" }), default));

        Assert.Equal("ASSISTANT_DRAFT_INVALID", error.Code);
        Assert.Equal(ClassAssistantReplyComposer.AlreadyCreated(DraftTarget.Program, "vi"), error.Message);
        t.VerifySaves(Times.Never());
    }

    [Fact]
    public async Task Handle_WhenCreateCourseAfterCourseCreated_ThrowsDraftInvalid()
    {
        var t = new AssistantTestContext();
        var conversation = t.Conversation(draft: ClassAssistantDraft.Empty with { Target = DraftTarget.Class, CourseCreated = true });

        var error = await Assert.ThrowsAsync<ConflictException>(
            () => Handler(t).Handle(Command(conversation, Edit() with { CreateCourse = "AI 2" }, "en"), default));

        Assert.Equal("ASSISTANT_DRAFT_INVALID", error.Code);
        Assert.Equal("This conversation already created a course. Press + New to create another.", error.Message);
        t.VerifySaves(Times.Never());
    }

    [Fact]
    public async Task Handle_WhenCreateCourseFromClassDraft_SummaryHasNoChooseAgainLine()
    {
        var t = new AssistantTestContext();
        var conversation = t.Conversation(draft: AssistantTestContext.CompleteDraft() with { CourseId = null, CourseText = "robotics" });

        var result = await Handler(t).Handle(Command(conversation, Edit() with { CreateCourse = "Robotics" }), default);

        Assert.Equal("Đã sửa: Tên khóa → Robotics; Chuyển sang → tạo khóa học", result.EditMessage!.Content);
        Assert.DoesNotContain("chọn lại", result.EditMessage.Content);
    }

    [Fact]
    public async Task Handle_WhenCreateProgramFromCourseDraft_SummaryHasNoChooseAgainLine()
    {
        var t = new AssistantTestContext();
        var conversation = t.Conversation(draft: ClassAssistantDraft.Empty with
        {
            Target = DraftTarget.Course, ProgramText = "hope 2028", NewCourseName = "AI"
        });

        var result = await Handler(t).Handle(Command(conversation, Edit() with { CreateProgram = "Hope 2028" }), default);

        Assert.Equal("Đã sửa: Tên chương trình → Hope 2028; Chuyển sang → tạo chương trình", result.EditMessage!.Content);
    }

    [Fact]
    public async Task Handle_WhenCreateProgramWithoutName_SwitchesToProgramWithEmptyName()
    {
        var t = new AssistantTestContext();
        var conversation = t.Conversation(draft: ClassAssistantDraft.Empty with { Target = DraftTarget.Course, NewCourseName = "AI" });

        var result = await Handler(t).Handle(Command(conversation, Edit() with { CreateProgram = string.Empty }), default);

        var stored = ClassAssistantConversations.ReadDraft(conversation);
        Assert.Equal(DraftTarget.Program, stored.Target);
        Assert.Null(stored.NewProgramName);
        Assert.Equal("AI", stored.NewCourseName);
        Assert.Contains("Chuyển sang → tạo chương trình", result.EditMessage!.Content);
        Assert.Contains(DraftField.ProgramName, result.AssistantMessage!.Payload!.Missing);
    }

    [Fact]
    public async Task Handle_WhenUseExistingProgram_SkipsToCourseDraft()
    {
        var t = new AssistantTestContext();
        var conversation = t.Conversation(draft: ClassAssistantDraft.Empty with { Target = DraftTarget.Program, NewProgramName = "Hope 2026" });

        var result = await Handler(t).Handle(Command(conversation, Edit() with { UseExisting = "program:1" }), default);

        var stored = ClassAssistantConversations.ReadDraft(conversation);
        Assert.Equal(DraftTarget.Course, stored.Target);
        Assert.Equal(1, stored.ProgramId);
        Assert.Null(stored.NewProgramName);
        Assert.Contains("Chương trình → Hope 2026", result.EditMessage!.Content);
        Assert.Contains("Chuyển sang → tạo khóa học", result.EditMessage.Content);
    }

    [Fact]
    public async Task Handle_WhenUseExistingCourse_SkipsToClassDraft()
    {
        var t = new AssistantTestContext();
        var conversation = t.Conversation(draft: ClassAssistantDraft.Empty with { Target = DraftTarget.Course, ProgramId = 1, NewCourseName = "IELTS B1" });

        var result = await Handler(t).Handle(Command(conversation, Edit() with { UseExisting = "course:1" }), default);

        var stored = ClassAssistantConversations.ReadDraft(conversation);
        Assert.Equal(DraftTarget.Class, stored.Target);
        Assert.Equal(1, stored.CourseId);
        Assert.Null(stored.NewCourseName);
        Assert.Contains("Chuyển sang → tạo lớp", result.EditMessage!.Content);
        Assert.Equal(DraftTarget.Class, result.AssistantMessage!.Payload!.Target);
    }

    [Fact]
    public async Task Handle_WhenLevelChosen_SetsLevel()
    {
        var t = new AssistantTestContext();
        var conversation = t.Conversation(draft: ClassAssistantDraft.Empty with
        {
            Target = DraftTarget.Course, ProgramId = 1, NewCourseName = "AI", CourseLevelText = "co ban"
        });

        var result = await Handler(t).Handle(Command(conversation, Edit() with { CourseLevel = CourseLevel.Beginner }), default);

        var stored = ClassAssistantConversations.ReadDraft(conversation);
        Assert.Equal(CourseLevel.Beginner, stored.CourseLevel);
        Assert.Equal("Đã sửa: Trình độ → Nhập môn", result.EditMessage!.Content);
        Assert.True(result.EditMessage.Payload!.CanConfirm);
        Assert.Null(result.AssistantMessage);
    }

    [Fact]
    public async Task Handle_WhenReaskProgram_ClearsProgram()
    {
        var t = new AssistantTestContext();
        var conversation = t.Conversation(draft: ClassAssistantDraft.Empty with
        {
            Target = DraftTarget.Course, ProgramId = 1, NewCourseName = "AI", CourseLevel = CourseLevel.Beginner
        });

        var result = await Handler(t).Handle(Command(conversation, Edit() with { ReaskProgram = true }), default);

        Assert.Null(ClassAssistantConversations.ReadDraft(conversation).ProgramId);
        Assert.Equal("Đã sửa: Chương trình → chọn lại", result.EditMessage!.Content);
        var choices = result.EditMessage.Payload!.Choices;
        Assert.Contains(choices, c => c.Field == "program" && c.Value == "1");
        Assert.Contains(choices, c => c.Field == "newProgram");
    }

    [Fact]
    public async Task Handle_WhenProgramEdited_SummaryNamesEachChange()
    {
        var t = new AssistantTestContext();
        var conversation = t.Conversation(draft: ClassAssistantDraft.Empty with { Target = DraftTarget.Program });
        var edit = Edit() with
        {
            ProgramName = "Hope 2027", ProgramStartDate = new DateOnly(2027, 1, 1), ProgramEndDate = new DateOnly(2027, 6, 30)
        };

        var result = await Handler(t).Handle(Command(conversation, edit), default);

        Assert.Equal("Đã sửa: Tên chương trình → Hope 2027; Thời gian chương trình → 01/01/2027 – 30/06/2027", result.EditMessage!.Content);
        Assert.True(result.EditMessage.Payload!.CanConfirm);
        Assert.Equal(DraftTarget.Program, result.EditMessage.Payload.Target);
    }

    [Fact]
    public async Task Handle_WhenProgramChosenForCourse_SetsProgramAndNamesIt()
    {
        var t = new AssistantTestContext();
        var conversation = t.Conversation(draft: ClassAssistantDraft.Empty with { Target = DraftTarget.Course, NewCourseName = "AI" });

        var result = await Handler(t).Handle(Command(conversation, Edit() with { ProgramId = 1 }), default);

        Assert.Equal(1, ClassAssistantConversations.ReadDraft(conversation).ProgramId);
        Assert.Equal("Đã sửa: Chương trình → Hope 2026", result.EditMessage!.Content);
    }

    [Fact]
    public async Task Handle_WhenCourseNameEditedInEnglish_UsesEnglishSummary()
    {
        var t = new AssistantTestContext();
        var conversation = t.Conversation(draft: ClassAssistantDraft.Empty with { Target = DraftTarget.Course, ProgramId = 1 });

        var result = await Handler(t).Handle(Command(conversation, Edit() with { NewCourseName = "AI Basics" }, "en"), default);

        Assert.Equal("Updated: Course name → AI Basics", result.EditMessage!.Content);
    }

    [Fact]
    public async Task Handle_WhenConversationFinished_ThrowsCompletedWithNewMessage()
    {
        var t = new AssistantTestContext();
        var conversation = t.Conversation(status: AssistantConversationStatus.Completed, draft: AssistantTestContext.CompleteDraft());

        var error = await Assert.ThrowsAsync<ConflictException>(() => Handler(t).Handle(Command(conversation, Edit(name: "X")), default));

        Assert.Equal("ASSISTANT_CONVERSATION_COMPLETED", error.Code);
        Assert.Equal("This conversation has ended.", error.Message);
    }

    [Fact]
    public void Validate_WhenApplySlotMalformed_Fails()
    {
        var validator = new UpdateClassAssistantDraftCommandValidator();
        foreach (var bad in new[] { "19h-21h", "21:00-19:00", "19:00-19:00", "7:00-9:00" })
            Assert.False(validator.Validate(new UpdateClassAssistantDraftCommand(1, DateTimeOffset.UtcNow, "vi", Edit(applySlot: bad))).IsValid, bad);
        Assert.True(validator.Validate(new UpdateClassAssistantDraftCommand(1, DateTimeOffset.UtcNow, "vi", Edit(applySlot: "19:00-21:00"))).IsValid);
    }

    [Fact]
    public void Validate_WhenNoFieldProvided_Fails() =>
        Assert.False(new UpdateClassAssistantDraftCommandValidator()
            .Validate(new UpdateClassAssistantDraftCommand(1, DateTimeOffset.UtcNow, "vi", Edit())).IsValid);

    [Fact]
    public void Validate_WhenFieldsOutOfRange_Fails()
    {
        var validator = new UpdateClassAssistantDraftCommandValidator();
        UpdateClassAssistantDraftCommand With(ClassAssistantDraftEdit edit) => new(1, DateTimeOffset.UtcNow, "vi", edit);

        Assert.False(validator.Validate(With(Edit(capacity: 0))).IsValid);
        Assert.False(validator.Validate(With(Edit(capacity: 201))).IsValid);
        Assert.False(validator.Validate(With(Edit(name: new string('x', 201)))).IsValid);
        Assert.False(validator.Validate(With(Edit(slots: [new ClassAssistantSlotDto(DayOfWeek.Monday, new TimeOnly(21, 0), new TimeOnly(19, 0))]))).IsValid);
        Assert.True(validator.Validate(With(Edit(capacity: 200))).IsValid);
        Assert.False(validator.Validate(new UpdateClassAssistantDraftCommand(1, DateTimeOffset.UtcNow, "de", Edit(capacity: 5))).IsValid);
    }
}
