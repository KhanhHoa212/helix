using Helix.Application.Features.ClassAssistant.Drafts;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using MockQueryable.Moq;

namespace Helix.UnitTests.Features.ClassAssistant;

using Program = Helix.Domain.Entities.Program;

public class CourseDraftEvaluatorTests
{
    private static Program NewProgram(long id, string name, ProgramStatus status = ProgramStatus.Active, int daysOld = 0) => new()
    {
        Id = id, Name = name, Status = status, CreatedAt = new DateTimeOffset(2026, 10, 1, 0, 0, 0, TimeSpan.Zero).AddDays(-daysOld)
    };

    private static Course NewCourse(long id, string name, Program program, CourseStatus status = CourseStatus.Active) =>
        new() { Id = id, Name = name, ProgramId = program.Id, Program = program, Status = status };

    private static CourseDraftEvaluator Build(IList<Program> programs, IList<Course>? courses = null)
    {
        var context = MockDbSetFactory.CreateContext();
        context.SetupGet(c => c.Programs).Returns(programs.BuildMockDbSet().Object);
        context.SetupGet(c => c.Courses).Returns((courses ?? new List<Course>()).BuildMockDbSet().Object);
        return new CourseDraftEvaluator(context.Object);
    }

    private static ClassAssistantDraft Draft(long? programId = 1, string? name = "AI Basics", CourseLevel? level = CourseLevel.Beginner) =>
        ClassAssistantDraft.Empty with { Target = DraftTarget.Course, ProgramId = programId, NewCourseName = name, CourseLevel = level };

    [Fact]
    public async Task EvaluateAsync_WhenProgramNotGiven_OffersFiveNewestOpenProgramsAndNewProgram()
    {
        var programs = Enumerable.Range(1, 7).Select(i => NewProgram(i, $"P{i}", daysOld: 10 - i)).ToList();
        programs.Add(NewProgram(8, "Closed", ProgramStatus.Archived, daysOld: 0));
        var draft = ClassAssistantDraft.Empty with { Target = DraftTarget.Course, NewCourseName = "AI", CourseLevel = CourseLevel.Beginner };

        var evaluation = await Build(programs).EvaluateAsync(draft, "vi", default);

        Assert.Contains(DraftField.CourseProgram, evaluation.Missing);
        var offered = evaluation.Choices.Where(c => c.Field == "program").Select(c => c.Value).ToList();
        Assert.Equal(["7", "6", "5", "4", "3"], offered);
        var created = Assert.Single(evaluation.Choices, c => c.Field == "newProgram");
        Assert.Equal(string.Empty, created.Value);
        Assert.Equal("Tạo chương trình mới", created.Label);
        Assert.False(evaluation.CanConfirm);
        Assert.Equal(DraftTarget.Course, evaluation.Target);
    }

    [Fact]
    public async Task EvaluateAsync_WhenProgramAlreadyCreated_DoesNotOfferNewProgram()
    {
        var programs = new List<Program> { NewProgram(1, "Spring Camp") };
        var asked = ClassAssistantDraft.Empty with { Target = DraftTarget.Course, ProgramCreated = true, NewCourseName = "AI" };
        var typed = asked with { ProgramText = "Hope 2027" };
        var gone = asked with { ProgramId = 99 };

        foreach (var draft in new[] { asked, typed, gone })
        {
            var evaluation = await Build(programs).EvaluateAsync(draft, "vi", default);

            Assert.DoesNotContain(evaluation.Choices, c => c.Field == "newProgram");
            Assert.Contains(evaluation.Choices, c => c.Field == "program");
        }
    }

    [Fact]
    public async Task EvaluateAsync_WhenProgramTextMatchesNone_OffersCreateProgramWithText()
    {
        var draft = Draft(programId: null) with { ProgramText = "Hope 2027" };

        var evaluation = await Build([NewProgram(1, "Spring Camp")]).EvaluateAsync(draft, "vi", default);

        Assert.Contains(evaluation.Issues, i => i.Code == DraftIssueCodes.ProgramNotFound && i.Blocking);
        var choice = Assert.Single(evaluation.Choices, c => c.Field == "newProgram");
        Assert.Equal("Hope 2027", choice.Value);
        Assert.Equal("Tạo chương trình mới \"Hope 2027\"", choice.Label);
        Assert.Contains(DraftField.CourseProgram, evaluation.Missing);
    }

    [Fact]
    public async Task EvaluateAsync_WhenProgramTextMatchesNoneInEnglish_LabelsButtonInEnglish()
    {
        var draft = Draft(programId: null) with { ProgramText = "Hope 2027" };

        var evaluation = await Build([]).EvaluateAsync(draft, "en", default);

        Assert.Equal("Create new program \"Hope 2027\"", Assert.Single(evaluation.Choices, c => c.Field == "newProgram").Label);
    }

    [Fact]
    public async Task EvaluateAsync_WhenProgramTextMatchesOne_SelectsItAndClearsText()
    {
        var draft = Draft(programId: null) with { ProgramText = "hope 2027" };

        var evaluation = await Build([NewProgram(3, "Hope 2027"), NewProgram(4, "Spring Camp")]).EvaluateAsync(draft, "vi", default);

        Assert.Equal(3, evaluation.Draft.ProgramId);
        Assert.Null(evaluation.Draft.ProgramText);
        Assert.Equal("Hope 2027", evaluation.Course!.ProgramName);
        Assert.True(evaluation.CanConfirm);
    }

    [Fact]
    public async Task EvaluateAsync_WhenProgramTextMatchesTwo_BlocksWithChoices()
    {
        var draft = Draft(programId: null) with { ProgramText = "hope" };

        var evaluation = await Build([NewProgram(1, "Hope 2026"), NewProgram(2, "Hope 2027")]).EvaluateAsync(draft, "vi", default);

        Assert.Contains(evaluation.Issues, i => i.Code == DraftIssueCodes.ProgramAmbiguous && i.Blocking);
        Assert.Equal(2, evaluation.Choices.Count(c => c.Field == "program"));
        Assert.Null(evaluation.Draft.ProgramId);
        Assert.False(evaluation.CanConfirm);
    }

    [Theory]
    [InlineData(ProgramStatus.Archived)]
    [InlineData(ProgramStatus.Completed)]
    public async Task EvaluateAsync_WhenProgramArchivedOrCompleted_Blocks(ProgramStatus status)
    {
        var evaluation = await Build([NewProgram(1, "Old", status)]).EvaluateAsync(Draft(), "vi", default);

        Assert.Contains(evaluation.Issues, i => i.Code == DraftIssueCodes.ProgramClosed && i.Blocking);
        Assert.Null(evaluation.Draft.ProgramId);
        Assert.False(evaluation.CanConfirm);
    }

    [Fact]
    public async Task EvaluateAsync_WhenProgramDoesNotExist_BlocksAsNotFound()
    {
        var evaluation = await Build([]).EvaluateAsync(Draft(programId: 99), "vi", default);

        Assert.Contains(evaluation.Issues, i => i.Code == DraftIssueCodes.ProgramNotFound && i.Blocking);
        Assert.Null(evaluation.Draft.ProgramId);
        Assert.False(evaluation.CanConfirm);
    }

    [Fact]
    public async Task EvaluateAsync_WhenLevelMissing_OffersThreeLevelChoices()
    {
        var evaluation = await Build([NewProgram(1, "Hope")]).EvaluateAsync(Draft(level: null), "vi", default);

        Assert.Contains(DraftField.CourseLevel, evaluation.Missing);
        var levels = evaluation.Choices.Where(c => c.Field == "level").ToList();
        Assert.Equal(["Beginner", "Elementary", "Intermediate"], levels.Select(c => c.Value));
        Assert.Equal(["Nhập môn", "Sơ cấp", "Trung cấp"], levels.Select(c => c.Label));
        Assert.DoesNotContain(evaluation.Issues, i => i.Code == DraftIssueCodes.CourseLevelUnclear);
    }

    [Fact]
    public async Task EvaluateAsync_WhenLevelMissingInEnglish_LabelsInEnglish()
    {
        var evaluation = await Build([NewProgram(1, "Hope")]).EvaluateAsync(Draft(level: null), "en", default);

        Assert.Equal(["Beginner", "Elementary", "Intermediate"], evaluation.Choices.Where(c => c.Field == "level").Select(c => c.Label));
    }

    [Fact]
    public async Task EvaluateAsync_WhenLevelTextUnclear_KeepsLevelEmptyAndExplains()
    {
        var draft = Draft(level: null) with { CourseLevelText = "co ban" };

        var evaluation = await Build([NewProgram(1, "Hope")]).EvaluateAsync(draft, "vi", default);

        Assert.Null(evaluation.Draft.CourseLevel);
        var issue = Assert.Single(evaluation.Issues, i => i.Code == DraftIssueCodes.CourseLevelUnclear);
        Assert.False(issue.Blocking);
        Assert.Equal("co ban", issue.Args["text"]);
        Assert.Contains(DraftField.CourseLevel, evaluation.Missing);
        Assert.Equal(3, evaluation.Choices.Count(c => c.Field == "level"));
    }

    [Fact]
    public async Task EvaluateAsync_WhenNameMissing_ReportsCourseName()
    {
        var evaluation = await Build([NewProgram(1, "Hope")]).EvaluateAsync(Draft(name: null), "vi", default);

        Assert.Contains(DraftField.CourseName, evaluation.Missing);
        Assert.False(evaluation.CanConfirm);
    }

    [Fact]
    public async Task EvaluateAsync_WhenNameGoalOrDescriptionTooLong_Blocks()
    {
        var draft = Draft(name: new string('n', 201)) with { CourseGoal = new string('g', 501), CourseDescription = new string('d', 2001) };

        var evaluation = await Build([NewProgram(1, "Hope")]).EvaluateAsync(draft, "vi", default);

        Assert.Contains(evaluation.Issues, i => i.Code == DraftIssueCodes.CourseNameTooLong && i.Blocking);
        Assert.Contains(evaluation.Issues, i => i.Code == DraftIssueCodes.CourseGoalTooLong && i.Blocking);
        Assert.Contains(evaluation.Issues, i => i.Code == DraftIssueCodes.CourseDescriptionTooLong && i.Blocking);
        Assert.False(evaluation.CanConfirm);
    }

    [Fact]
    public async Task EvaluateAsync_WhenSameNameInSameProgram_WarnsWithUseExisting()
    {
        var hope = NewProgram(1, "Hope");
        var other = NewProgram(2, "Other");
        var courses = new List<Course> { NewCourse(7, "ai basics", hope), NewCourse(8, "AI Basics", other) };

        var evaluation = await Build([hope, other], courses).EvaluateAsync(Draft(name: "  AI   Basics "), "vi", default);

        Assert.False(Assert.Single(evaluation.Issues, i => i.Code == DraftIssueCodes.DuplicateCourseName).Blocking);
        var choice = Assert.Single(evaluation.Choices, c => c.Field == "useExisting");
        Assert.Equal("course:7", choice.Value);
        Assert.Equal("Dùng khóa đã có", choice.Label);
        Assert.True(evaluation.CanConfirm);
    }

    [Fact]
    public async Task EvaluateAsync_WhenSameNameCourseIsArchived_DoesNotWarn()
    {
        var hope = NewProgram(1, "Hope");
        var courses = new List<Course> { NewCourse(7, "AI Basics", hope, CourseStatus.Archived) };

        var evaluation = await Build([hope], courses).EvaluateAsync(Draft(), "vi", default);

        Assert.DoesNotContain(evaluation.Issues, i => i.Code == DraftIssueCodes.DuplicateCourseName);
    }

    [Fact]
    public async Task EvaluateAsync_WhenComplete_CanConfirm()
    {
        var evaluation = await Build([NewProgram(1, "Hope")]).EvaluateAsync(
            Draft() with { CourseGoal = "Speak", CourseDescription = "About" }, "vi", default);

        Assert.True(evaluation.CanConfirm);
        Assert.Empty(evaluation.Missing);
        Assert.Empty(evaluation.Issues);
        var course = evaluation.Course!;
        Assert.Equal(1, course.ProgramId);
        Assert.Equal("Hope", course.ProgramName);
        Assert.Equal("AI Basics", course.Name);
        Assert.Equal(CourseLevel.Beginner, course.Level);
        Assert.Equal("Speak", course.Goal);
        Assert.Equal("About", course.Description);
    }
}
