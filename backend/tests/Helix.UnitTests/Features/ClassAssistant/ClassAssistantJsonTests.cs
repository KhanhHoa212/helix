using System.Text.Json;
using Helix.Application.Features.ClassAssistant.Common;
using Helix.Application.Features.ClassAssistant.Drafts;
using Helix.Application.Features.ClassAssistant.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;

namespace Helix.UnitTests.Features.ClassAssistant;

public class ClassAssistantJsonTests
{
    [Fact]
    public void DraftJson_RoundTripKeepsEnumsDatesAndSlots()
    {
        var draft = ClassAssistantDraft.Empty with
        {
            CourseId = 12,
            Name = "B1 Gold",
            NameIsTemplate = true,
            StartDate = new DateOnly(2026, 12, 1),
            EndDate = new DateOnly(2027, 2, 28),
            Slots =
            [
                new DraftSlot(DayOfWeek.Monday, new TimeOnly(19, 0), new TimeOnly(21, 0), null),
                new DraftSlot(DayOfWeek.Friday, null, null, PartOfDay.Evening)
            ],
            MentorId = 7,
            MentorAsked = true,
            Capacity = 25
        };
        var conversation = new AssistantConversation { CurrentDraftJson = ClassAssistantConversations.WriteDraft(draft) };

        var read = ClassAssistantConversations.ReadDraft(conversation);

        Assert.Contains("\"Monday\"", conversation.CurrentDraftJson);
        Assert.Contains("\"Evening\"", conversation.CurrentDraftJson);
        Assert.Equal(draft.CourseId, read.CourseId);
        Assert.Equal(draft.StartDate, read.StartDate);
        Assert.Equal(draft.EndDate, read.EndDate);
        Assert.True(ClassAssistantDraftMerger.SameSlots(draft.Slots, read.Slots));
        Assert.Equal(DayOfWeek.Monday, read.Slots![0].Day);
        Assert.Equal(new TimeOnly(19, 0), read.Slots[0].Start);
        Assert.Equal(PartOfDay.Evening, read.Slots[1].PartOfDay);
        Assert.True(read.NameIsTemplate);
        Assert.True(read.MentorAsked);
        Assert.Equal(25, read.Capacity);
    }

    [Fact]
    public void ReadDraft_WhenStoredBeforeTargets_IsClassDraft()
    {
        var old = "{\"courseId\":12,\"name\":\"B1\",\"nameIsTemplate\":true,\"nameDeferred\":false,"
            + "\"slots\":[{\"day\":\"Monday\",\"start\":\"19:00:00\",\"end\":\"21:00:00\",\"partOfDay\":null}],"
            + "\"mentorId\":7,\"mentorDeferred\":false,\"mentorAsked\":true,\"capacity\":25}";

        var read = ClassAssistantConversations.ReadDraft(new AssistantConversation { CurrentDraftJson = old });

        Assert.Equal(DraftTarget.Class, read.Target);
        Assert.Null(read.Awaiting);
        Assert.Equal(12, read.CourseId);
        Assert.Equal(7, read.MentorId);
        Assert.Equal(25, read.Capacity);
        Assert.Equal(DayOfWeek.Monday, Assert.Single(read.Slots!).Day);
    }

    [Fact]
    public void ReadDraft_WhenStoredBeforeCreatedFlags_HasFalseFlags()
    {
        var stored = "{\"target\":\"Course\",\"awaiting\":null,\"programId\":3,\"newCourseName\":\"AI\"}";

        var read = ClassAssistantConversations.ReadDraft(new AssistantConversation { CurrentDraftJson = stored });

        Assert.False(read.ProgramCreated);
        Assert.False(read.CourseCreated);
        Assert.Equal(DraftTarget.Course, read.Target);
    }

    [Fact]
    public void DraftJson_RoundTripKeepsTargetAwaitingAndProgramCourseFields()
    {
        var draft = ClassAssistantDraft.Empty with
        {
            Target = DraftTarget.Course, Awaiting = DraftTarget.Class, ProgramId = 5, NewProgramName = "P",
            ProgramStartDate = new DateOnly(2027, 1, 1), NewCourseName = "C", CourseLevel = CourseLevel.Elementary,
            CourseLevelText = "so cap", CourseGoal = "g"
        };
        var conversation = new AssistantConversation { CurrentDraftJson = ClassAssistantConversations.WriteDraft(draft) };

        var read = ClassAssistantConversations.ReadDraft(conversation);

        Assert.Equal(draft, read);
        Assert.Contains("\"Elementary\"", conversation.CurrentDraftJson);
    }

    [Fact]
    public void ReadDraft_WhenNothingStored_ReturnsEmpty()
    {
        Assert.Equal(ClassAssistantDraft.Empty, ClassAssistantConversations.ReadDraft(new AssistantConversation()));
        Assert.Equal(ClassAssistantDraft.Empty,
            ClassAssistantConversations.ReadDraft(new AssistantConversation { CurrentDraftJson = "  " }));
    }

    [Fact]
    public void PayloadJson_RoundTripKeepsIssuesAndChoices()
    {
        var payload = new ClassAssistantPayloadDto(
            new ClassAssistantDraftDto(1, "IELTS B1", "Hope 2026", "B1 - Lớp 01", true, null, null,
                [new ClassAssistantDraftSlotDto(DayOfWeek.Tuesday, null, null)], null, null, false, 30, null),
            [DraftField.Dates],
            [new DraftIssue(DraftIssueCodes.SlotNotInTimetable, new Dictionary<string, string> { ["suggestion"] = "19:00–21:00" }, true)],
            [new DraftChoice("slot", "19:00-21:00", "19:00–21:00")],
            true, false);
        var message = new AssistantMessage
        {
            Id = 3, Role = AssistantMessageRole.Assistant, Kind = AssistantMessageKind.Text, Content = "x",
            PayloadJson = JsonSerializer.Serialize(payload, ClassAssistantJson.Options)
        };

        var dto = ClassAssistantConversations.ToDto(message);

        Assert.Contains("\"Dates\"", message.PayloadJson);
        var read = dto.Payload!;
        Assert.Equal([DraftField.Dates], read.Missing);
        Assert.Equal("19:00–21:00", Assert.Single(read.Issues).Args["suggestion"]);
        Assert.Equal("19:00-21:00", Assert.Single(read.Choices).Value);
        Assert.Equal(DayOfWeek.Tuesday, Assert.Single(read.Draft.Slots).Day);
        Assert.True(read.AskMentor);
    }

    [Fact]
    public void Payload_WrittenWithoutNotices_ReadsBackWithNullNotices()
    {
        var message = new AssistantMessage
        {
            Id = 4, Role = AssistantMessageRole.Assistant, Kind = AssistantMessageKind.Text, Content = "x",
            PayloadJson = "{\"draft\":{\"courseId\":1,\"courseName\":\"IELTS B1\",\"programName\":\"Hope 2026\",\"name\":null,"
                + "\"nameIsTemplate\":false,\"startDate\":null,\"endDate\":null,\"slots\":[],\"mentorId\":null,\"mentorName\":null,"
                + "\"mentorDeferred\":false,\"capacity\":30,\"sessionsPreviewCount\":null},\"missing\":[],\"issues\":[],\"choices\":[],"
                + "\"askMentor\":false,\"canConfirm\":false}"
        };

        var dto = ClassAssistantConversations.ToDto(message);

        Assert.NotNull(dto.Payload);
        Assert.Null(dto.Payload!.Notices);
    }

    [Fact]
    public void ToDto_WhenPayloadHasNoTarget_IsClassPayload()
    {
        var message = new AssistantMessage
        {
            Id = 4, Role = AssistantMessageRole.Assistant, Kind = AssistantMessageKind.Text, Content = "x",
            PayloadJson = "{\"draft\":{\"courseId\":1,\"courseName\":\"IELTS B1\",\"programName\":\"Hope 2026\",\"name\":null,"
                + "\"nameIsTemplate\":false,\"startDate\":null,\"endDate\":null,\"slots\":[],\"mentorId\":null,\"mentorName\":null,"
                + "\"mentorDeferred\":false,\"capacity\":30,\"sessionsPreviewCount\":null},\"missing\":[],\"issues\":[],\"choices\":[],"
                + "\"askMentor\":false,\"canConfirm\":false}"
        };

        var dto = ClassAssistantConversations.ToDto(message);

        Assert.Equal(DraftTarget.Class, dto.Payload!.Target);
        Assert.Null(dto.Payload.Program);
        Assert.Null(dto.Payload.Course);
        Assert.Null(dto.Payload.Awaiting);
        Assert.Null(dto.CreatedItem);
    }

    [Theory]
    [InlineData(AssistantMessageKind.ProgramCreated, DraftTarget.Program)]
    [InlineData(AssistantMessageKind.CourseCreated, DraftTarget.Course)]
    public void ToDto_ReadsCreatedItemForProgramAndCourseKinds(AssistantMessageKind kind, DraftTarget target)
    {
        var message = new AssistantMessage
        {
            Id = 9, Role = AssistantMessageRole.System, Kind = kind, Content = "done",
            PayloadJson = JsonSerializer.Serialize(new CreatedItemPayloadDto(target, 55, "Hope 2027",
                [new DraftChoice("continue", string.Empty, "Có"), new DraftChoice("finish", string.Empty, "Không")]), ClassAssistantJson.Options)
        };

        var dto = ClassAssistantConversations.ToDto(message);

        Assert.Null(dto.Payload);
        Assert.Null(dto.ClassCreated);
        Assert.Equal(target, dto.CreatedItem!.Kind);
        Assert.Equal(55, dto.CreatedItem.Id);
        Assert.Equal("Hope 2027", dto.CreatedItem.Name);
        Assert.Equal(["continue", "finish"], dto.CreatedItem.Choices.Select(c => c.Field));
    }

    [Fact]
    public void ToDto_ForClassCreatedMessage_ReadsClassCreatedPayload()
    {
        var message = new AssistantMessage
        {
            Id = 9, Role = AssistantMessageRole.System, Kind = AssistantMessageKind.ClassCreated, Content = "done",
            PayloadJson = JsonSerializer.Serialize(new ClassCreatedPayloadDto(55, "B1 - Lớp 01", 38, false), ClassAssistantJson.Options)
        };

        var dto = ClassAssistantConversations.ToDto(message);

        Assert.Null(dto.Payload);
        Assert.Equal(55, dto.ClassCreated!.ClassId);
        Assert.Equal(38, dto.ClassCreated.SessionsCount);
    }

    [Fact]
    public void ToDto_WhenPayloadIsUnreadable_ReturnsMessageWithoutPayload()
    {
        var message = new AssistantMessage
        {
            Id = 1, Role = AssistantMessageRole.Assistant, Kind = AssistantMessageKind.Text, Content = "x", PayloadJson = "{broken"
        };

        var dto = ClassAssistantConversations.ToDto(message);

        Assert.Null(dto.Payload);
        Assert.Equal("x", dto.Content);
    }
}
