using Helix.Application.Features.Programs.Commands.UpdateProgram;
using Helix.Domain.Enums;

namespace Helix.UnitTests.Features.Programs;

public class UpdateProgramCommandValidatorTests
{
    private readonly UpdateProgramCommandValidator _validator = new();

    [Fact]
    public async Task Validate_WhenStatusIsArchived_ReturnsValidationError()
    {
        var command = new UpdateProgramCommand(
            1,
            "Program",
            null,
            ProgramStatus.Archived,
            null,
            null,
            null);

        var result = await _validator.ValidateAsync(command);

        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, error => error.PropertyName == nameof(command.Status));
    }

    [Theory]
    [InlineData(ProgramStatus.Draft)]
    [InlineData(ProgramStatus.Active)]
    [InlineData(ProgramStatus.Completed)]
    public async Task Validate_WhenStatusIsEditable_IsValid(ProgramStatus status)
    {
        var command = new UpdateProgramCommand(1, "Program", null, status, null, null, null);

        var result = await _validator.ValidateAsync(command);

        Assert.True(result.IsValid);
    }

    private static UpdateProgramCommand Valid() =>
        new(1, "Program", null, ProgramStatus.Draft, null, null, null);

    private async Task Invalid(UpdateProgramCommand command, string property)
    {
        var result = await _validator.ValidateAsync(command);
        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, e => e.PropertyName == property);
    }

    private async Task Accepted(UpdateProgramCommand command)
    {
        var result = await _validator.ValidateAsync(command);
        Assert.True(result.IsValid);
        Assert.Empty(result.Errors);
    }

    [Fact]
    public Task Validate_WithZeroId_RejectsId() => Invalid(Valid() with { Id = 0 }, "Id");

    [Fact]
    public Task Validate_WithEmptyName_RejectsName() => Invalid(Valid() with { Name = "" }, "Name");

    [Fact]
    public Task Validate_With200CharacterName_AcceptsName() => Accepted(Valid() with { Name = new string('a', 200) });

    [Fact]
    public Task Validate_With201CharacterName_RejectsName() => Invalid(Valid() with { Name = new string('a', 201) }, "Name");

    [Fact]
    public Task Validate_With200CharacterNameAndPadding_RejectsRawLength() =>
        Invalid(Valid() with { Name = " " + new string('a', 200) + " " }, "Name");

    [Fact]
    public Task Validate_With2000CharacterDescription_AcceptsDescription() =>
        Accepted(Valid() with { Description = new string('a', 2000) });

    [Fact]
    public Task Validate_With2001CharacterDescription_RejectsDescription() =>
        Invalid(Valid() with { Description = new string('a', 2001) }, "Description");

    [Fact]
    public Task Validate_WithEndBeforeStart_RejectsEndDate() =>
        Invalid(Valid() with { StartDate = new DateOnly(2026, 9, 1), EndDate = new DateOnly(2026, 1, 1) }, "EndDate");

    [Fact]
    public Task Validate_WithEqualDates_AcceptsDates() =>
        Accepted(Valid() with { StartDate = new DateOnly(2026, 9, 1), EndDate = new DateOnly(2026, 9, 1) });

    [Fact]
    public Task Validate_WithUnknownStatus_RejectsStatus() =>
        Invalid(Valid() with { Status = (ProgramStatus)999 }, "Status");
}
