using Helix.Application.Features.ClassAssistant.Commands.UpdateDraft;
using Helix.Application.Features.ClassAssistant.DTOs;
using Helix.Domain.Enums;

namespace Helix.UnitTests.Features.ClassAssistant;

public class UpdateClassAssistantDraftCommandValidatorTests
{
    private static ClassAssistantDraftEdit Empty() => new(null, null, null, null, null, null, null, null);

    private static UpdateClassAssistantDraftCommand Command(ClassAssistantDraftEdit edit, string language = "vi") =>
        new(1, DateTimeOffset.UtcNow, language, edit);

    private static bool IsValid(ClassAssistantDraftEdit edit) => new UpdateClassAssistantDraftCommandValidator().Validate(Command(edit)).IsValid;

    [Fact]
    public void Validate_WhenContinueAndFinishTogether_Fails() =>
        Assert.False(IsValid(Empty() with { ContinueNext = true, Finish = true }));

    [Fact]
    public void Validate_WhenOnlyContinueOrOnlyFinish_Passes()
    {
        Assert.True(IsValid(Empty() with { ContinueNext = true }));
        Assert.True(IsValid(Empty() with { Finish = true }));
    }

    [Theory]
    [InlineData("program:12", true)]
    [InlineData("course:1", true)]
    [InlineData("class:1", false)]
    [InlineData("program:", false)]
    [InlineData("program:abc", false)]
    [InlineData("program:1 ", false)]
    [InlineData("course:-3", false)]
    public void Validate_WhenUseExistingMalformed_Fails(string value, bool valid) =>
        Assert.Equal(valid, IsValid(Empty() with { UseExisting = value }));

    [Fact]
    public void Validate_WhenProgramEndBeforeStart_Fails()
    {
        Assert.False(IsValid(Empty() with { ProgramStartDate = new DateOnly(2027, 6, 30), ProgramEndDate = new DateOnly(2027, 1, 1) }));
        Assert.True(IsValid(Empty() with { ProgramStartDate = new DateOnly(2027, 1, 1), ProgramEndDate = new DateOnly(2027, 1, 1) }));
        Assert.True(IsValid(Empty() with { ProgramStartDate = new DateOnly(2027, 6, 30) }));
    }

    [Fact]
    public void Validate_WhenNewFieldsAreTheOnlyChange_Passes()
    {
        Assert.True(IsValid(Empty() with { ProgramId = 3 }));
        Assert.True(IsValid(Empty() with { ProgramName = "Hope" }));
        Assert.True(IsValid(Empty() with { NewCourseName = "AI" }));
        Assert.True(IsValid(Empty() with { CourseLevel = CourseLevel.Beginner }));
        Assert.True(IsValid(Empty() with { CreateProgram = string.Empty }));
        Assert.True(IsValid(Empty() with { CreateCourse = "AI" }));
        Assert.True(IsValid(Empty() with { ReaskProgram = true }));
    }

    [Fact]
    public void Validate_WhenSlotDayIsUndefined_Fails() =>
        Assert.False(IsValid(Empty() with { Slots = [new((DayOfWeek)7, new TimeOnly(8, 0), new TimeOnly(9, 0))] }));

    [Fact]
    public void Validate_WhenNothingChanges_Fails() => Assert.False(IsValid(Empty()));

    [Fact]
    public void Validate_WhenNamesLongerThan200_Fails()
    {
        var longName = new string('x', 201);
        Assert.False(IsValid(Empty() with { ProgramName = longName }));
        Assert.False(IsValid(Empty() with { NewCourseName = longName }));
        Assert.False(IsValid(Empty() with { CreateProgram = longName }));
        Assert.False(IsValid(Empty() with { CreateCourse = longName }));
        Assert.True(IsValid(Empty() with { ProgramName = new string('x', 200) }));
    }

    [Fact]
    public void Validate_WhenCourseLevelIsNotAnEnumValue_Fails() =>
        Assert.False(IsValid(Empty() with { CourseLevel = (CourseLevel)99 }));
}
