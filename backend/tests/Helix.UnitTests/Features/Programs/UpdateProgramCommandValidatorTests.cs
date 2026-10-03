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
}
