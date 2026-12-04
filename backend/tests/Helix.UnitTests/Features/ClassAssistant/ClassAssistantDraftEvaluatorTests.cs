using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.ClassAssistant.Drafts;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.Features.Classes;
using Helix.UnitTests.TestSupport;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.ClassAssistant;

public class ClassAssistantDraftEvaluatorTests
{
    private static readonly DateOnly Dec1 = new(2026, 12, 1);
    private static readonly DateOnly Feb28 = new(2027, 2, 28);

    private static Helix.Domain.Entities.Program NewProgram(long id, string name, bool dates = true,
        ProgramStatus status = ProgramStatus.Active) => new()
    {
        Id = id,
        Name = name,
        Status = status,
        StartDate = dates ? new DateOnly(2026, 9, 1) : null,
        EndDate = dates ? new DateOnly(2027, 12, 31) : null
    };

    private static Course NewCourse(long id, string name, Helix.Domain.Entities.Program program) =>
        new() { Id = id, Name = name, ProgramId = program.Id, Program = program, Status = CourseStatus.Active };

    private static User NewMentor(long id, string name) =>
        new() { Id = id, FullName = name, Role = UserRole.Mentor, Status = UserStatus.Active };

    private static DraftSlot Slot(DayOfWeek day, string? start, string? end, PartOfDay? part = null) =>
        new(day, start is null ? null : TimeOnly.Parse(start), end is null ? null : TimeOnly.Parse(end), part);

    private static IReadOnlyList<DraftSlot> MonWedFri() =>
        [Slot(DayOfWeek.Monday, "19:00", "21:00"), Slot(DayOfWeek.Wednesday, "19:00", "21:00"), Slot(DayOfWeek.Friday, "19:00", "21:00")];

    private static ClassAssistantDraft Complete(long courseId = 1) => ClassAssistantDraft.Empty with
    {
        CourseId = courseId,
        StartDate = Dec1,
        EndDate = Feb28,
        Slots = MonWedFri(),
        MentorDeferred = true
    };

    private static ClassAssistantDraftEvaluator Build(
        IList<Course>? courses = null, IList<Class>? classes = null, IList<Session>? sessions = null,
        IList<User>? users = null, IList<TimetableConfiguration>? timetable = null, IDateTimeService? clock = null,
        bool withUsers = true)
    {
        var context = MockDbSetFactory.CreateContext();
        context.SetupGet(c => c.Courses).Returns((courses ?? new List<Course>()).BuildMockDbSet().Object);
        context.SetupGet(c => c.Classes).Returns((classes ?? new List<Class>()).BuildMockDbSet().Object);
        context.SetupGet(c => c.Sessions).Returns((sessions ?? new List<Session>()).BuildMockDbSet().Object);
        if (withUsers) context.SetupGet(c => c.Users).Returns((users ?? new List<User>()).BuildMockDbSet().Object);
        if (timetable is not null)
            context.SetupGet(c => c.TimetableConfigurations).Returns(timetable.BuildMockDbSet().Object);
        return new ClassAssistantDraftEvaluator(context.Object, clock ?? AcademicTestData.Clock);
    }

    private static TimetableConfiguration Timetable(params (string Start, string End)[] slots) => new()
    {
        Slots = slots.Select((s, i) => new TimetableSlot(i + 1, TimeOnly.Parse(s.Start), TimeOnly.Parse(s.End))).ToList()
    };

    private static List<Course> StandardCourse(out Helix.Domain.Entities.Program program)
    {
        program = NewProgram(1, "Hope 2026");
        return [NewCourse(1, "IELTS B1", program)];
    }

    private static Class ClassOf(long id, long mentorId, Course course, string day, string start, string end,
        ClassStatus status = ClassStatus.Upcoming, string name = "Other") => new()
    {
        Id = id,
        Name = name,
        CourseId = course.Id,
        Course = course,
        MentorId = mentorId,
        Status = status,
        StartDate = Dec1,
        EndDate = Feb28,
        ScheduleSlots = [new ClassScheduleSlot(Enum.Parse<DayOfWeek>(day), TimeOnly.Parse(start), TimeOnly.Parse(end))]
    };

    [Fact]
    public async Task EvaluateAsync_WhenCourseNotFound_OffersCreateCourseWithText()
    {
        var evaluator = Build(StandardCourse(out _));
        var draft = ClassAssistantDraft.Empty with { CourseText = "AI co ban" };

        var result = await evaluator.EvaluateAsync(draft, "vi", default);

        Assert.Contains(result.Issues, i => i.Code == DraftIssueCodes.CourseNotFound);
        var choice = Assert.Single(result.Choices, c => c.Field == "newCourse");
        Assert.Equal("AI co ban", choice.Value);
        Assert.Equal("Tạo khóa mới \"AI co ban\"", choice.Label);
    }

    [Fact]
    public async Task EvaluateAsync_WhenCourseTextMatchesTwo_AlsoOffersCreateCourse()
    {
        var courses = new List<Course>
        {
            NewCourse(1, "AI cơ bản", NewProgram(1, "Hope 2026")),
            NewCourse(2, "AI cơ bản", NewProgram(2, "Hope 2027"))
        };
        var draft = ClassAssistantDraft.Empty with { CourseText = "ai co ban" };

        var result = await Build(courses).EvaluateAsync(draft, "en", default);

        Assert.Equal("Create new course \"ai co ban\"", Assert.Single(result.Choices, c => c.Field == "newCourse").Label);
    }

    [Fact]
    public async Task EvaluateAsync_WhenCourseAlreadyCreated_DoesNotOfferNewCourse()
    {
        var draft = ClassAssistantDraft.Empty with { CourseCreated = true, CourseText = "AI co ban" };

        var result = await Build(StandardCourse(out _)).EvaluateAsync(draft, "vi", default);

        Assert.DoesNotContain(result.Choices, c => c.Field == "newCourse");
        Assert.Contains(result.Choices, c => c.Field == "course");
    }

    [Fact]
    public async Task EvaluateAsync_WhenCourseIsPicked_OffersNoCreateCourseButton()
    {
        var result = await Build(StandardCourse(out _)).EvaluateAsync(Complete(), "vi", default);

        Assert.DoesNotContain(result.Choices, c => c.Field == "newCourse");
        Assert.Equal(DraftTarget.Class, result.Target);
    }

    [Fact]
    public async Task EvaluateAsync_UsesEvaluatorOfTarget()
    {
        var program = NewProgram(1, "Hope 2026");
        var context = MockDbSetFactory.CreateContext();
        context.SetupGet(c => c.Programs).Returns(new List<Helix.Domain.Entities.Program> { program }.BuildMockDbSet().Object);
        context.SetupGet(c => c.Courses).Returns(new List<Course> { NewCourse(1, "IELTS B1", program) }.BuildMockDbSet().Object);
        context.SetupGet(c => c.Classes).Returns(new List<Class>().BuildMockDbSet().Object);
        context.SetupGet(c => c.Sessions).Returns(new List<Session>().BuildMockDbSet().Object);
        context.SetupGet(c => c.Users).Returns(new List<User>().BuildMockDbSet().Object);
        var clock = AcademicTestData.Clock;

        var forProgram = await AssistantDraftEvaluation.EvaluateAsync(context.Object, clock,
            ClassAssistantDraft.Empty with { Target = DraftTarget.Program }, "vi", default);
        var forCourse = await AssistantDraftEvaluation.EvaluateAsync(context.Object, clock,
            ClassAssistantDraft.Empty with { Target = DraftTarget.Course }, "vi", default);
        var forClass = await AssistantDraftEvaluation.EvaluateAsync(context.Object, clock, ClassAssistantDraft.Empty, "vi", default);

        Assert.Equal(DraftTarget.Program, forProgram.Target);
        Assert.NotNull(forProgram.Program);
        Assert.Equal(DraftTarget.Course, forCourse.Target);
        Assert.NotNull(forCourse.Course);
        Assert.Equal(DraftTarget.Class, forClass.Target);
        Assert.Null(forClass.Program);
        Assert.Null(forClass.Course);
    }

    [Fact]
    public async Task EvaluateAsync_WithEmptyDraft_ListsCourseScheduleDatesAsMissing()
    {
        var program = NewProgram(1, "Hope 2026");
        var courses = Enumerable.Range(1, 10).Select(i => NewCourse(i, $"Course {i:00}", program)).ToList();
        var evaluator = Build(courses);

        var result = await evaluator.EvaluateAsync(ClassAssistantDraft.Empty, "vi", default);

        Assert.Equal([DraftField.Course, DraftField.Schedule, DraftField.Dates], result.Missing);
        Assert.False(result.CanConfirm);
        Assert.Equal(8, result.Choices.Count(c => c.Field == "course"));
    }

    [Fact]
    public async Task EvaluateAsync_WhenCourseTextMatchesTwoPrograms_ReturnsChoicesWithProgramNames()
    {
        var courses = new List<Course>
        {
            NewCourse(1, "AI cơ bản", NewProgram(1, "Hope 2026")),
            NewCourse(2, "AI cơ bản", NewProgram(2, "Hope 2027"))
        };
        var evaluator = Build(courses);

        var result = await evaluator.EvaluateAsync(ClassAssistantDraft.Empty with { CourseText = "ai co ban" }, "vi", default);

        Assert.Contains(result.Issues, i => i.Code == DraftIssueCodes.CourseAmbiguous);
        var choices = result.Choices.Where(c => c.Field == "course").ToList();
        Assert.Equal(2, choices.Count);
        Assert.Contains(choices, c => c.Label.Contains("Hope 2026"));
        Assert.Contains(choices, c => c.Label.Contains("Hope 2027"));
        Assert.Contains(DraftField.Course, result.Missing);
    }

    [Fact]
    public async Task EvaluateAsync_WhenCourseTextWithoutDiacriticsMatchesOneCourse_ResolvesCourseId()
    {
        var courses = new List<Course>
        {
            NewCourse(5, "AI cơ bản", NewProgram(1, "Hope 2026")),
            NewCourse(6, "IELTS B1", NewProgram(1, "Hope 2026"))
        };
        var evaluator = Build(courses);

        var result = await evaluator.EvaluateAsync(ClassAssistantDraft.Empty with { CourseText = "ai co ban" }, "vi", default);

        Assert.Equal(5, result.Draft.CourseId);
        Assert.Null(result.Draft.CourseText);
        Assert.DoesNotContain(DraftField.Course, result.Missing);
        Assert.Equal("AI cơ bản", result.Labels.CourseName);
    }

    [Fact]
    public async Task EvaluateAsync_WhenCourseTextIsShortWord_DoesNotMatchInsideOtherWords()
    {
        var courses = new List<Course>
        {
            NewCourse(5, "AI cơ bản", NewProgram(1, "Hope 2026")),
            NewCourse(7, "Toán đại số cơ bản", NewProgram(1, "Hope 2026"))
        };
        var evaluator = Build(courses);

        var result = await evaluator.EvaluateAsync(ClassAssistantDraft.Empty with { CourseText = "ai co ban" }, "vi", default);

        Assert.Equal(5, result.Draft.CourseId);
        Assert.DoesNotContain(result.Issues, i => i.Code == DraftIssueCodes.CourseAmbiguous);
    }

    [Fact]
    public async Task EvaluateAsync_WhenCourseTextIsPrefixOfLongWord_Matches()
    {
        var courses = new List<Course> { NewCourse(6, "IELTS Foundation", NewProgram(1, "Hope 2026")) };
        var evaluator = Build(courses);

        var result = await evaluator.EvaluateAsync(ClassAssistantDraft.Empty with { CourseText = "found" }, "vi", default);

        Assert.Equal(6, result.Draft.CourseId);
    }

    [Fact]
    public async Task EvaluateAsync_WhenSlotTimeNotInTimetable_ReportsNearestSlotWithoutChangingDraft()
    {
        var courses = StandardCourse(out _);
        var evaluator = Build(courses, timetable: [Timetable(("17:00", "19:00"), ("19:00", "21:00"))]);
        var draft = Complete() with { Slots = [Slot(DayOfWeek.Monday, "19:00", "20:30")] };

        var result = await evaluator.EvaluateAsync(draft, "vi", default);

        var issue = Assert.Single(result.Issues, i => i.Code == DraftIssueCodes.SlotNotInTimetable);
        Assert.Equal("19:00–21:00", issue.Args["suggestion"]);
        Assert.Contains(result.Choices, c => c.Field == "slot" && c.Value == "19:00-21:00");
        Assert.Equal(new TimeOnly(20, 30), result.Draft.Slots![0].End);
        Assert.Contains(DraftField.Schedule, result.Missing);
        Assert.False(result.CanConfirm);
    }

    [Fact]
    public async Task EvaluateAsync_WithEmptyDraft_DoesNotReportNameInvalid()
    {
        var evaluator = Build(StandardCourse(out _));

        var result = await evaluator.EvaluateAsync(ClassAssistantDraft.Empty, "vi", default);

        Assert.DoesNotContain(result.Issues, i => i.Code == DraftIssueCodes.NameInvalid);
    }

    [Fact]
    public async Task EvaluateAsync_WhenTimetableNotConfigured_AcceptsAnyValidTime()
    {
        var evaluator = Build(StandardCourse(out _));
        var draft = Complete() with { Slots = [Slot(DayOfWeek.Monday, "19:00", "20:30")] };

        var result = await evaluator.EvaluateAsync(draft, "vi", default);

        Assert.DoesNotContain(result.Issues, i => i.Code == DraftIssueCodes.SlotNotInTimetable);
        Assert.DoesNotContain(DraftField.Schedule, result.Missing);
    }

    [Fact]
    public async Task EvaluateAsync_WhenTimetableConfigured_IgnoresDerivedDefaults()
    {
        var sessions = new List<Session>
        {
            new() { Id = 1, ClassId = 1, MentorId = 9, SessionDate = Dec1, StartTime = new TimeOnly(19, 0), EndTime = new TimeOnly(21, 0) }
        };
        var evaluator = Build(StandardCourse(out _), sessions: sessions, timetable: [Timetable(("18:00", "20:00"))]);
        var draft = Complete() with { Slots = [Slot(DayOfWeek.Monday, "19:00", "21:00")] };

        var result = await evaluator.EvaluateAsync(draft, "vi", default);

        var issue = Assert.Single(result.Issues, i => i.Code == DraftIssueCodes.SlotNotInTimetable);
        Assert.Equal("18:00–20:00", issue.Args["suggestion"]);
    }

    [Fact]
    public async Task EvaluateAsync_WhenMoreThan28Slots_ReturnsScheduleInvalid()
    {
        var evaluator = Build(StandardCourse(out _));
        var slots = Enumerable.Range(0, 29)
            .Select(i => Slot((DayOfWeek)(i % 7), $"{6 + i / 7:00}:00", $"{6 + i / 7:00}:30")).ToList();

        var result = await evaluator.EvaluateAsync(Complete() with { Slots = slots }, "vi", default);

        var issue = Assert.Single(result.Issues, i => i.Code == DraftIssueCodes.ScheduleInvalid);
        Assert.True(issue.Blocking);
        Assert.Equal("too_many_slots", issue.Args["reason"]);
        Assert.Equal("28", issue.Args["max"]);
        Assert.False(result.CanConfirm);
    }

    [Fact]
    public async Task EvaluateAsync_WhenTwoSlotsOverlapOnOneDay_ReportsOverlappingSlots()
    {
        var evaluator = Build(StandardCourse(out _));
        var slots = new[] { Slot(DayOfWeek.Monday, "19:00", "21:00"), Slot(DayOfWeek.Monday, "20:00", "22:00") };

        var result = await evaluator.EvaluateAsync(Complete() with { Slots = slots }, "vi", default);

        var issue = Assert.Single(result.Issues, i => i.Code == DraftIssueCodes.ScheduleInvalid);
        Assert.Equal("overlapping_slots", issue.Args["reason"]);
        Assert.Equal("Monday", issue.Args["day"]);
        Assert.DoesNotContain("detail", issue.Args.Keys);
        Assert.False(result.CanConfirm);
    }

    [Fact]
    public async Task EvaluateAsync_WhenSlotEndsBeforeItStarts_ReportsEndNotAfterStart()
    {
        var evaluator = Build(StandardCourse(out _));
        var slots = new[] { Slot(DayOfWeek.Friday, "21:00", "19:00") };

        var result = await evaluator.EvaluateAsync(Complete() with { Slots = slots }, "vi", default);

        var issue = Assert.Single(result.Issues, i => i.Code == DraftIssueCodes.ScheduleInvalid);
        Assert.Equal("end_not_after_start", issue.Args["reason"]);
        Assert.Equal("Friday", issue.Args["day"]);
        Assert.Equal("21:00", issue.Args["start"]);
        Assert.Equal("19:00", issue.Args["end"]);
    }

    [Fact]
    public async Task EvaluateAsync_WhenCapacityOutOfRange_ReturnsBlockingIssue()
    {
        var evaluator = Build(StandardCourse(out _));

        var result = await evaluator.EvaluateAsync(Complete() with { Capacity = 99999 }, "vi", default);

        Assert.Contains(result.Issues, i => i.Code == DraftIssueCodes.CapacityOutOfRange && i.Blocking);
        Assert.False(result.CanConfirm);
    }

    [Fact]
    public async Task EvaluateAsync_WhenNameLongerThan200_ReturnsNameInvalid()
    {
        var evaluator = Build(StandardCourse(out _));

        var result = await evaluator.EvaluateAsync(Complete() with { Name = new string('x', 201) }, "vi", default);

        Assert.Contains(result.Issues, i => i.Code == DraftIssueCodes.NameInvalid && i.Blocking);
        Assert.False(result.CanConfirm);
    }

    [Fact]
    public async Task EvaluateAsync_WhenOnlyEveningGiven_OffersEveningSlotChoices()
    {
        var evaluator = Build(StandardCourse(out _),
            timetable: [Timetable(("07:00", "09:00"), ("17:00", "19:00"), ("19:00", "21:00"))]);
        var draft = Complete() with { Slots = [Slot(DayOfWeek.Monday, null, null, PartOfDay.Evening)] };

        var result = await evaluator.EvaluateAsync(draft, "vi", default);

        Assert.Equal(["17:00-19:00", "19:00-21:00"], result.Choices.Where(c => c.Field == "slot").Select(c => c.Value));
        Assert.Contains(DraftField.Schedule, result.Missing);
    }

    [Fact]
    public async Task EvaluateAsync_WhenDatesOutsideProgram_ReturnsBlockingIssue()
    {
        var evaluator = Build(StandardCourse(out _));
        var draft = Complete() with { StartDate = new DateOnly(2026, 8, 1), EndDate = new DateOnly(2026, 12, 1) };

        var result = await evaluator.EvaluateAsync(draft, "vi", default);

        Assert.Contains(result.Issues, i => i.Code == DraftIssueCodes.DatesOutsideProgram && i.Blocking);
        Assert.False(result.CanConfirm);
    }

    [Fact]
    public async Task EvaluateAsync_WhenEndBeforeStart_ReturnsBlockingIssue()
    {
        var evaluator = Build(StandardCourse(out _));
        var draft = Complete() with { StartDate = Feb28, EndDate = Dec1 };

        var result = await evaluator.EvaluateAsync(draft, "vi", default);

        Assert.Contains(result.Issues, i => i.Code == DraftIssueCodes.EndBeforeStart && i.Blocking);
    }

    [Fact]
    public async Task EvaluateAsync_WhenFirstSessionAlreadyStarted_ReturnsSessionsInPast()
    {
        var clock = Mock.Of<IDateTimeService>(c => c.UtcNow == new DateTime(2026, 12, 2, 13, 0, 0, DateTimeKind.Utc));
        var evaluator = Build(StandardCourse(out _), clock: clock);
        var draft = Complete() with
        {
            StartDate = new DateOnly(2026, 12, 2),
            EndDate = new DateOnly(2026, 12, 31),
            Slots = [Slot(DayOfWeek.Wednesday, "19:00", "21:00")]
        };

        var result = await evaluator.EvaluateAsync(draft, "vi", default);

        Assert.Contains(result.Issues, i => i.Code == DraftIssueCodes.SessionsInPast && i.Blocking);
        Assert.False(result.CanConfirm);
    }

    [Fact]
    public async Task EvaluateAsync_WhenFirstSessionInPast_OffersDateFixWithoutMentorChoices()
    {
        var clock = Mock.Of<IDateTimeService>(c => c.UtcNow == new DateTime(2026, 12, 2, 13, 0, 0, DateTimeKind.Utc));
        var users = Enumerable.Range(1, 3).Select(i => NewMentor(i, $"Mentor {i}")).ToList();
        var evaluator = Build(StandardCourse(out _), users: users, clock: clock);
        var draft = Complete() with
        {
            StartDate = new DateOnly(2026, 12, 2),
            EndDate = new DateOnly(2026, 12, 31),
            Slots = [Slot(DayOfWeek.Wednesday, "19:00", "21:00")],
            MentorDeferred = false
        };

        var result = await evaluator.EvaluateAsync(draft, "vi", default);

        Assert.Contains(result.Issues, i => i.Code == DraftIssueCodes.SessionsInPast && i.Blocking);
        Assert.Contains(result.Choices, c => c.Field == "applyDates");
        Assert.DoesNotContain(result.Choices, c => c.Field == "mentor" || c.Field == "mentorLater");
        Assert.False(result.AskMentor);
    }

    [Fact]
    public async Task EvaluateAsync_WhenNoSessionFallsInPeriod_DoesNotOfferMentorChoices()
    {
        var users = Enumerable.Range(1, 3).Select(i => NewMentor(i, $"Mentor {i}")).ToList();
        var evaluator = Build(StandardCourse(out _), users: users);
        var draft = Complete() with
        {
            StartDate = Dec1,
            EndDate = Dec1,
            Slots = [Slot(DayOfWeek.Monday, "19:00", "21:00")],
            MentorDeferred = false
        };

        var result = await evaluator.EvaluateAsync(draft, "vi", default);

        Assert.Contains(result.Issues, i => i.Code == DraftIssueCodes.NoSessionsInPeriod && i.Blocking);
        Assert.DoesNotContain(result.Choices, c => c.Field == "mentor" || c.Field == "mentorLater");
        Assert.False(result.AskMentor);
    }

    [Fact]
    public async Task EvaluateAsync_WhenProgramHasNoDates_ReturnsProgramDatesMissing()
    {
        var program = NewProgram(1, "Hope 2026", dates: false);
        var evaluator = Build([NewCourse(1, "IELTS B1", program)]);

        var result = await evaluator.EvaluateAsync(Complete(), "vi", default);

        Assert.Contains(result.Issues, i => i.Code == DraftIssueCodes.ProgramDatesMissing && i.Blocking);
        Assert.False(result.CanConfirm);
    }

    [Fact]
    public async Task EvaluateAsync_WhenNameMissing_AppliesNextTemplateName()
    {
        var courses = StandardCourse(out _);
        var classes = new List<Class> { new() { Id = 1, CourseId = 1, Name = "IELTS B1 - Lớp 01" } };
        var evaluator = Build(courses, classes);

        var result = await evaluator.EvaluateAsync(Complete(), "vi", default);

        Assert.Equal("IELTS B1 - Lớp 02", result.Draft.Name);
        Assert.True(result.Draft.NameIsTemplate);
    }

    [Fact]
    public async Task EvaluateAsync_WhenNameDuplicatesExistingClass_WarnsWithoutBlocking()
    {
        var courses = StandardCourse(out _);
        var classes = new List<Class> { new() { Id = 1, CourseId = 1, Name = "B1 Gold" } };
        var evaluator = Build(courses, classes);

        var result = await evaluator.EvaluateAsync(Complete() with { Name = "b1 gold" }, "vi", default);

        var issue = Assert.Single(result.Issues, i => i.Code == DraftIssueCodes.DuplicateClassName);
        Assert.False(issue.Blocking);
        Assert.True(result.CanConfirm);
    }

    [Fact]
    public async Task EvaluateAsync_WhenScheduleAndDatesKnown_SuggestsAtMostFiveFreeMentors()
    {
        var courses = StandardCourse(out _);
        var users = Enumerable.Range(1, 7).Select(i => NewMentor(i, $"Mentor {i}")).ToList();
        var classes = new List<Class> { ClassOf(10, 3, courses[0], "Monday", "19:00", "21:00") };
        var evaluator = Build(courses, classes, users: users);
        var draft = Complete() with { MentorDeferred = false };

        var result = await evaluator.EvaluateAsync(draft, "vi", default);

        Assert.True(result.AskMentor);
        var mentors = result.Choices.Where(c => c.Field == "mentor").ToList();
        Assert.Equal(5, mentors.Count);
        Assert.DoesNotContain(mentors, c => c.Value == "3");
        Assert.Single(result.Choices, c => c.Field == "mentorLater");
    }

    [Fact]
    public async Task EvaluateAsync_WithScheduleButNoCourse_DoesNotCheckMentors()
    {
        // Only the name lookup may read Users here: no conflict check and no mentor suggestions without a course.
        var evaluator = Build(StandardCourse(out _), users: [NewMentor(7, "Lan Nguyễn")]);
        var draft = Complete() with { CourseId = null, MentorDeferred = false, MentorId = 7 };

        var result = await evaluator.EvaluateAsync(draft, "vi", default);

        Assert.False(result.AskMentor);
        Assert.DoesNotContain(result.Issues, i => i.Code == DraftIssueCodes.MentorConflict);
        Assert.Equal(7, result.Draft.MentorId);
    }

    [Fact]
    public async Task EvaluateAsync_UsesSameMentorFiltersAsEnsureAsync()
    {
        var program = NewProgram(1, "Hope 2026");
        var archivedProgram = NewProgram(2, "Old", status: ProgramStatus.Archived);
        var course = NewCourse(1, "IELTS B1", program);
        var archivedCourse = NewCourse(2, "Old", archivedProgram);
        var classes = new List<Class>
        {
            ClassOf(10, 1, course, "Monday", "19:00", "21:00", ClassStatus.Completed),
            ClassOf(11, 1, archivedCourse, "Monday", "19:00", "21:00")
        };
        var evaluator = Build([course], classes, users: [NewMentor(1, "Mentor 1")]);

        var result = await evaluator.EvaluateAsync(Complete() with { MentorDeferred = false }, "vi", default);

        Assert.Contains(result.Choices, c => c.Field == "mentor" && c.Value == "1");
    }

    private static Session MentorSession(long mentorId, DateOnly date, string start = "19:00", string end = "21:00") => new()
    {
        Id = 500 + mentorId, ClassId = 90, MentorId = mentorId, Status = SessionStatus.Upcoming,
        SessionDate = date, StartTime = TimeOnly.Parse(start), EndTime = TimeOnly.Parse(end)
    };

    [Fact]
    public async Task EvaluateAsync_WhenProgramIsDraft_DoesNotSuggestBusyMentor()
    {
        var program = NewProgram(1, "Hope 2026", status: ProgramStatus.Draft);
        var courses = new List<Course> { NewCourse(1, "IELTS B1", program) };
        var users = new List<User> { NewMentor(1, "Mentor A"), NewMentor(2, "Mentor B") };
        // 2026-12-07 is a Monday inside the draft's period.
        var sessions = new List<Session> { MentorSession(1, new DateOnly(2026, 12, 7)) };
        var evaluator = Build(courses, sessions: sessions, users: users);

        var result = await evaluator.EvaluateAsync(Complete() with { MentorDeferred = false }, "vi", default);

        var mentors = result.Choices.Where(c => c.Field == "mentor").Select(c => c.Value).ToList();
        Assert.DoesNotContain("1", mentors);
        Assert.Contains("2", mentors);
    }

    [Fact]
    public async Task EvaluateAsync_WhenProgramIsDraftAndChosenMentorIsBusy_ReportsMentorConflict()
    {
        var program = NewProgram(1, "Hope 2026", status: ProgramStatus.Draft);
        var courses = new List<Course> { NewCourse(1, "IELTS B1", program) };
        var sessions = new List<Session> { MentorSession(1, new DateOnly(2026, 12, 7)) };
        var evaluator = Build(courses, sessions: sessions, users: [NewMentor(1, "Mentor A")]);

        var result = await evaluator.EvaluateAsync(Complete() with { MentorDeferred = false, MentorId = 1 }, "vi", default);

        var issue = Assert.Single(result.Issues, i => i.Code == DraftIssueCodes.MentorConflict);
        Assert.True(issue.Blocking);
        Assert.False(result.CanConfirm);
    }

    [Fact]
    public async Task EvaluateAsync_WithChosenMentorButIncompleteSchedule_StillReturnsMentorName()
    {
        var courses = StandardCourse(out _);
        var evaluator = Build(courses, users: [NewMentor(7, "Lan Nguyễn")], timetable: [Timetable(("17:00", "19:00"))]);
        // 19:00-20:30 matches no configured slot, so the schedule is incomplete and the mentor checks are skipped.
        var draft = Complete() with { MentorDeferred = false, MentorId = 7, Slots = [Slot(DayOfWeek.Monday, "19:00", "20:30")] };

        var result = await evaluator.EvaluateAsync(draft, "vi", default);

        Assert.Equal("Lan Nguyễn", result.Labels.MentorName);
        Assert.DoesNotContain(result.Issues, i => i.Code == DraftIssueCodes.MentorConflict);
        Assert.Equal(7, result.Draft.MentorId);
        Assert.Contains(DraftField.Schedule, result.Missing);
    }

    [Fact]
    public async Task EvaluateAsync_WhenChosenMentorIsBusy_ReportsBlockingConflict()
    {
        var courses = StandardCourse(out _);
        var classes = new List<Class> { ClassOf(10, 1, courses[0], "Monday", "19:00", "21:00") };
        var evaluator = Build(courses, classes, users: [NewMentor(1, "Lan Nguyễn")]);

        var result = await evaluator.EvaluateAsync(Complete() with { MentorDeferred = false, MentorId = 1 }, "vi", default);

        var issue = Assert.Single(result.Issues, i => i.Code == DraftIssueCodes.MentorConflict);
        Assert.True(issue.Blocking);
        Assert.Equal("Lan Nguyễn", issue.Args["mentor"]);
        Assert.False(result.CanConfirm);
    }

    [Fact]
    public async Task EvaluateAsync_WithoutMentor_PreviewsSessionsWithoutThrowing()
    {
        var evaluator = Build(StandardCourse(out _), users: []);

        var result = await evaluator.EvaluateAsync(Complete() with { MentorDeferred = false, MentorAsked = true }, "vi", default);

        Assert.Equal(38, result.SessionsPreviewCount);
        Assert.True(result.CanConfirm);
    }

    [Fact]
    public async Task EvaluateAsync_WhenMentorDeferred_CanConfirmWithoutMentor()
    {
        var evaluator = Build(StandardCourse(out _), users: []);

        var result = await evaluator.EvaluateAsync(Complete(), "vi", default);

        Assert.True(result.CanConfirm);
        Assert.False(result.AskMentor);
    }

    [Fact]
    public async Task EvaluateAsync_WhenComplete_CanConfirmAndPreviewsSessionCount()
    {
        var evaluator = Build(StandardCourse(out _));

        var result = await evaluator.EvaluateAsync(Complete(), "vi", default);

        Assert.True(result.CanConfirm);
        Assert.Equal(38, result.SessionsPreviewCount);
        Assert.Empty(result.Missing);
        Assert.Equal("Hope 2026", result.Labels.ProgramName);
    }
}
