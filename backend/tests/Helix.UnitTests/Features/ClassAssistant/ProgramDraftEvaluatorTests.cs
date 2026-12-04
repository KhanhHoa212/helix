using Helix.Application.Features.ClassAssistant.Drafts;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using MockQueryable.Moq;

namespace Helix.UnitTests.Features.ClassAssistant;

using Program = Helix.Domain.Entities.Program;

public class ProgramDraftEvaluatorTests
{
    private static readonly DateOnly Jan1 = new(2027, 1, 1);
    private static readonly DateOnly Jun30 = new(2027, 6, 30);

    private static Program NewProgram(long id, string name, ProgramStatus status = ProgramStatus.Active) =>
        new() { Id = id, Name = name, Status = status, StartDate = new DateOnly(2026, 9, 1), EndDate = new DateOnly(2027, 12, 31) };

    private static ProgramDraftEvaluator Build(params Program[] programs)
    {
        var context = MockDbSetFactory.CreateContext();
        context.SetupGet(c => c.Programs).Returns(programs.ToList().BuildMockDbSet().Object);
        return new ProgramDraftEvaluator(context.Object);
    }

    private static ClassAssistantDraft Draft(string? name = "Hope 2027", DateOnly? start = null, DateOnly? end = null) =>
        ClassAssistantDraft.Empty with
        {
            Target = DraftTarget.Program,
            NewProgramName = name,
            ProgramStartDate = start ?? Jan1,
            ProgramEndDate = end ?? Jun30
        };

    [Fact]
    public async Task EvaluateAsync_WhenNameAndDatesMissing_ReportsBothMissing()
    {
        var draft = ClassAssistantDraft.Empty with { Target = DraftTarget.Program };

        var evaluation = await Build().EvaluateAsync(draft, "vi", default);

        Assert.Contains(DraftField.ProgramName, evaluation.Missing);
        Assert.Contains(DraftField.ProgramDates, evaluation.Missing);
        Assert.False(evaluation.CanConfirm);
        Assert.Equal(DraftTarget.Program, evaluation.Target);
        Assert.NotNull(evaluation.Program);
        Assert.False(evaluation.AskMentor);
        Assert.Null(evaluation.SessionsPreviewCount);
    }

    [Fact]
    public async Task EvaluateAsync_WhenOnlyOneDateGiven_ReportsDatesMissing()
    {
        var draft = ClassAssistantDraft.Empty with { Target = DraftTarget.Program, NewProgramName = "P", ProgramStartDate = Jan1 };

        var evaluation = await Build().EvaluateAsync(draft, "vi", default);

        Assert.Equal([DraftField.ProgramDates], evaluation.Missing);
    }

    [Fact]
    public async Task EvaluateAsync_WhenEndBeforeStart_Blocks()
    {
        var evaluation = await Build().EvaluateAsync(Draft(start: Jun30, end: Jan1), "vi", default);

        var issue = Assert.Single(evaluation.Issues, i => i.Code == DraftIssueCodes.ProgramEndBeforeStart);
        Assert.True(issue.Blocking);
        Assert.False(evaluation.CanConfirm);
    }

    [Fact]
    public async Task EvaluateAsync_WhenEndEqualsStart_IsAccepted()
    {
        var evaluation = await Build().EvaluateAsync(Draft(start: Jan1, end: Jan1), "vi", default);

        Assert.DoesNotContain(evaluation.Issues, i => i.Code == DraftIssueCodes.ProgramEndBeforeStart);
        Assert.True(evaluation.CanConfirm);
    }

    [Fact]
    public async Task EvaluateAsync_WhenNameLongerThan200_Blocks()
    {
        var evaluation = await Build().EvaluateAsync(Draft(name: new string('a', 201)), "vi", default);

        Assert.True(Assert.Single(evaluation.Issues, i => i.Code == DraftIssueCodes.ProgramNameTooLong).Blocking);
        Assert.False(evaluation.CanConfirm);
    }

    [Fact]
    public async Task EvaluateAsync_WhenName200Characters_IsAccepted()
    {
        var evaluation = await Build().EvaluateAsync(Draft(name: new string('a', 200)), "vi", default);

        Assert.True(evaluation.CanConfirm);
    }

    [Fact]
    public async Task EvaluateAsync_WhenDescriptionOrLinkTooLong_Blocks()
    {
        var draft = Draft() with { ProgramDescription = new string('d', 2001), HopeSchoolLink = new string('l', 256) };

        var evaluation = await Build().EvaluateAsync(draft, "vi", default);

        Assert.Contains(evaluation.Issues, i => i.Code == DraftIssueCodes.ProgramDescriptionTooLong && i.Blocking);
        Assert.Contains(evaluation.Issues, i => i.Code == DraftIssueCodes.HopeSchoolLinkTooLong && i.Blocking);
        Assert.False(evaluation.CanConfirm);
    }

    [Fact]
    public async Task EvaluateAsync_WhenSameNameExists_WarnsWithUseExisting()
    {
        var evaluation = await Build(NewProgram(4, "Hope 2026")).EvaluateAsync(Draft(name: "  hope   2026 "), "vi", default);

        var warning = Assert.Single(evaluation.Issues, i => i.Code == DraftIssueCodes.DuplicateProgramName);
        Assert.False(warning.Blocking);
        var choice = Assert.Single(evaluation.Choices, c => c.Field == "useExisting");
        Assert.Equal("program:4", choice.Value);
        Assert.Equal("Dùng chương trình đã có", choice.Label);
        Assert.True(evaluation.CanConfirm);
    }

    [Fact]
    public async Task EvaluateAsync_WhenSameNameExistsInEnglish_LabelsButtonInEnglish()
    {
        var evaluation = await Build(NewProgram(4, "Hope 2026")).EvaluateAsync(Draft(name: "Hope 2026"), "en", default);

        Assert.Equal("Use the existing program", Assert.Single(evaluation.Choices, c => c.Field == "useExisting").Label);
    }

    [Theory]
    [InlineData(ProgramStatus.Archived)]
    [InlineData(ProgramStatus.Completed)]
    public async Task EvaluateAsync_WhenSameNameIsArchivedOrCompleted_DoesNotWarn(ProgramStatus status)
    {
        var evaluation = await Build(NewProgram(4, "Hope 2026", status)).EvaluateAsync(Draft(name: "Hope 2026"), "vi", default);

        Assert.DoesNotContain(evaluation.Issues, i => i.Code == DraftIssueCodes.DuplicateProgramName);
        Assert.DoesNotContain(evaluation.Choices, c => c.Field == "useExisting");
    }

    [Fact]
    public async Task EvaluateAsync_WhenComplete_CanConfirm()
    {
        var draft = Draft() with { ProgramDescription = "About", HopeSchoolLink = "https://hope.example" };

        var evaluation = await Build().EvaluateAsync(draft, "vi", default);

        Assert.True(evaluation.CanConfirm);
        Assert.Empty(evaluation.Missing);
        Assert.Empty(evaluation.Issues);
        Assert.Equal(new ProgramDraftDtoView("Hope 2027", Jan1, Jun30, "About", "https://hope.example"),
            new ProgramDraftDtoView(evaluation.Program!.Name, evaluation.Program.StartDate, evaluation.Program.EndDate,
                evaluation.Program.Description, evaluation.Program.HopeSchoolLink));
    }

    private sealed record ProgramDraftDtoView(string? Name, DateOnly? Start, DateOnly? End, string? Description, string? Link);
}
