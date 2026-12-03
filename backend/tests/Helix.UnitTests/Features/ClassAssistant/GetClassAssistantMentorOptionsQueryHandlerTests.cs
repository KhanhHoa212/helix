using Helix.Application.Common.Exceptions;
using Helix.Application.Features.ClassAssistant.Drafts;
using Helix.Application.Features.ClassAssistant.Queries.GetMentorOptions;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Moq;

namespace Helix.UnitTests.Features.ClassAssistant;

public class GetClassAssistantMentorOptionsQueryHandlerTests
{
    private sealed class Fixture
    {
        public AssistantTestContext T = new();
        public GetClassAssistantMentorOptionsQueryHandler Handler() => new(T.Db, T.CurrentUser);

        public AssistantConversation Drafting() => T.Conversation(draft: AssistantTestContext.CompleteDraft());

        /// <summary>A class of the mentor on Monday 19:00-21:00 during the whole drafted period.</summary>
        public void MentorTeachesMonday(long mentorId, long classId = 900) =>
            T.Classes.Add(new Class
            {
                Id = classId, Name = $"Busy class {classId}", MentorId = mentorId, CourseId = 1,
                Status = ClassStatus.InProgress, Course = T.Courses[0],
                StartDate = new DateOnly(2026, 11, 1), EndDate = new DateOnly(2027, 3, 31),
                ScheduleSlots = [new ClassScheduleSlot(DayOfWeek.Monday, new TimeOnly(19, 0), new TimeOnly(21, 0))]
            });
    }

    private static GetClassAssistantMentorOptionsQuery Query(long id, string? search = null, string language = "vi") =>
        new(id, search, language);

    [Fact]
    public async Task Handle_WithEmptySearch_ListsAllActiveMentorsAvailableFirstThenByLoadThenName()
    {
        var f = new Fixture();
        f.T.AddMentor(21, "Lan Nguyễn");
        f.T.AddMentor(22, "An Trần");
        f.T.AddMentor(23, "Bình Lê");
        f.T.AddMentor(24, "Cường Vũ");
        f.T.Users.Add(new User { Id = 25, FullName = "Inactive Mentor", Role = UserRole.Mentor, Status = UserStatus.Inactive });
        f.MentorTeachesMonday(24);
        // Lan teaches a Tuesday class (free for the draft) so her load is higher than An and Bình.
        f.T.Classes.Add(new Class
        {
            Id = 901, Name = "Tuesday", MentorId = 21, CourseId = 1, Status = ClassStatus.InProgress, Course = f.T.Courses[0],
            StartDate = new DateOnly(2026, 11, 1), EndDate = new DateOnly(2027, 3, 31),
            ScheduleSlots = [new ClassScheduleSlot(DayOfWeek.Tuesday, new TimeOnly(19, 0), new TimeOnly(21, 0))]
        });
        var conversation = f.Drafting();

        var result = await f.Handler().Handle(Query(conversation.Id), default);

        Assert.Equal(["An Trần", "Bình Lê", "Lan Nguyễn", "Cường Vũ"], result.Select(m => m.FullName));
        Assert.Equal([true, true, true, false], result.Select(m => m.Available));
        Assert.Equal(1, result.Single(m => m.Id == 21).ActiveClassCount);
        Assert.Null(result[0].Conflict);
    }

    [Fact]
    public async Task Handle_WithSearch_KeepsOnlyMentorsWhoseNameMatches()
    {
        var f = new Fixture();
        f.T.AddMentor(21, "Lan Nguyễn");
        f.T.AddMentor(22, "Lan Anh Trần");
        f.T.AddMentor(23, "Bình Lê");
        var conversation = f.Drafting();

        var result = await f.Handler().Handle(Query(conversation.Id, "  lan "), default);

        Assert.Equal([21L, 22L], result.Select(m => m.Id).Order());
        Assert.Empty(await f.Handler().Handle(Query(conversation.Id, "xyz"), default));
        Assert.Equal([22L], (await f.Handler().Handle(Query(conversation.Id, "lan trần"), default)).Select(m => m.Id));
    }

    [Theory]
    [InlineData("vi", "Trùng lịch cố định của lớp Busy class 900.")]
    [InlineData("en", "Mentor has an overlapping recurring schedule in class Busy class 900.")]
    public async Task Handle_WhenMentorIsBusy_MarksUnavailableWithLocalizedConflict(string language, string expected)
    {
        var f = new Fixture();
        f.T.AddMentor(21, "Lan Nguyễn");
        f.MentorTeachesMonday(21);
        var conversation = f.Drafting();

        var option = Assert.Single(await f.Handler().Handle(Query(conversation.Id, "lan", language), default));

        Assert.False(option.Available);
        Assert.Equal(expected, option.Conflict);
        Assert.Equal(1, option.ActiveClassCount);
    }

    [Fact]
    public async Task Handle_WhenMentorHasAnOverlappingSession_ReportsTheDate()
    {
        var f = new Fixture();
        f.T.AddMentor(21, "Lan Nguyễn");
        f.T.Sessions.Add(new Session
        {
            Id = 700, ClassId = 90, MentorId = 21, Status = SessionStatus.Upcoming,
            SessionDate = new DateOnly(2026, 12, 7), StartTime = new TimeOnly(19, 30), EndTime = new TimeOnly(20, 30)
        });
        var conversation = f.Drafting();

        var option = Assert.Single(await f.Handler().Handle(Query(conversation.Id), default));

        Assert.False(option.Available);
        Assert.Equal("Trùng buổi học ngày 07/12/2026.", option.Conflict);
    }

    [Fact]
    public async Task Handle_ReturnsAtMostTwentyMentors()
    {
        var f = new Fixture();
        for (var i = 1; i <= 25; i++) f.T.AddMentor(100 + i, $"Mentor {i:00}");
        var conversation = f.Drafting();

        var result = await f.Handler().Handle(Query(conversation.Id), default);

        Assert.Equal(20, result.Count);
        Assert.Equal("Mentor 01", result[0].FullName);
    }

    [Fact]
    public async Task Handle_WhenCallerDoesNotOwnTheConversation_ThrowsNotFound()
    {
        var f = new Fixture();
        f.T.AddMentor(21, "Lan Nguyễn");
        var conversation = f.T.Conversation(userId: 999, draft: AssistantTestContext.CompleteDraft());

        await Assert.ThrowsAsync<NotFoundException>(() => f.Handler().Handle(Query(conversation.Id), default));
    }

    [Theory]
    [InlineData("vi", "Hãy chọn khóa học")]
    [InlineData("en", "Pick the course")]
    public async Task Handle_WhenDraftHasNoScheduleOrDates_ThrowsDraftInvalid(string language, string expected)
    {
        var f = new Fixture();
        f.T.AddMentor(21, "Lan Nguyễn");
        var conversation = f.T.Conversation(draft: ClassAssistantDraft.Empty with { CourseId = 1 });

        var error = await Assert.ThrowsAsync<ConflictException>(() => f.Handler().Handle(Query(conversation.Id, null, language), default));

        Assert.Equal("ASSISTANT_DRAFT_INVALID", error.Code);
        Assert.Contains(expected, error.Message);
    }

    [Fact]
    public async Task Handle_WhenSlotHasNoTimes_ThrowsDraftInvalid()
    {
        var f = new Fixture();
        var conversation = f.T.Conversation(draft: AssistantTestContext.CompleteDraft() with
        {
            Slots = [new DraftSlot(DayOfWeek.Monday, null, null, null)]
        });

        var error = await Assert.ThrowsAsync<ConflictException>(() => f.Handler().Handle(Query(conversation.Id), default));

        Assert.Equal("ASSISTANT_DRAFT_INVALID", error.Code);
    }

    [Fact]
    public async Task Handle_WhenDraftIsForAProgram_ThrowsDraftInvalid()
    {
        var f = new Fixture();
        var conversation = f.T.Conversation(draft: AssistantTestContext.CompleteDraft() with { Target = DraftTarget.Program });

        var error = await Assert.ThrowsAsync<ConflictException>(() => f.Handler().Handle(Query(conversation.Id), default));

        Assert.Equal("ASSISTANT_DRAFT_INVALID", error.Code);
    }

    [Fact]
    public async Task Handle_WhenConversationIsCompleted_ThrowsDraftInvalid()
    {
        var f = new Fixture();
        var conversation = f.T.Conversation(status: AssistantConversationStatus.Completed, draft: AssistantTestContext.CompleteDraft());

        var error = await Assert.ThrowsAsync<ConflictException>(() => f.Handler().Handle(Query(conversation.Id), default));

        Assert.Equal("ASSISTANT_DRAFT_INVALID", error.Code);
    }

    [Fact]
    public async Task Handle_WhenCourseNoLongerExists_ThrowsDraftInvalid()
    {
        var f = new Fixture();
        var conversation = f.T.Conversation(draft: AssistantTestContext.CompleteDraft() with { CourseId = 12345 });

        var error = await Assert.ThrowsAsync<ConflictException>(() => f.Handler().Handle(Query(conversation.Id), default));

        Assert.Equal("ASSISTANT_DRAFT_INVALID", error.Code);
    }

    [Fact]
    public async Task Handle_DoesNotWriteAnything()
    {
        var f = new Fixture();
        f.T.AddMentor(21, "Lan Nguyễn");
        var conversation = f.Drafting();

        await f.Handler().Handle(Query(conversation.Id), default);

        f.T.VerifySaves(Times.Never());
    }

    [Theory]
    [InlineData(0, null, "vi", false)]
    [InlineData(1, null, "vi", true)]
    [InlineData(1, "lan", "en", true)]
    [InlineData(1, null, "fr", false)]
    [InlineData(1, null, "", false)]
    public void Validator_ChecksIdAndLanguage(long id, string? search, string language, bool valid) =>
        Assert.Equal(valid, new GetClassAssistantMentorOptionsQueryValidator().Validate(Query(id, search, language)).IsValid);

    [Fact]
    public void Validator_RejectsSearchLongerThan100Characters()
    {
        var validator = new GetClassAssistantMentorOptionsQueryValidator();

        Assert.True(validator.Validate(Query(1, new string('a', 100))).IsValid);
        Assert.False(validator.Validate(Query(1, new string('a', 101))).IsValid);
    }
}
