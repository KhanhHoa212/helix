using Helix.Application.Features.Users.Commands.UpdateUser;
using Helix.Domain.Enums;

namespace Helix.UnitTests.Features.Users;

public class UpdateUserCommandValidatorTests
{
    private readonly UpdateUserCommandValidator _validator = new();

    [Fact]
    public void Validate_WithExpectedUpdatedAt_Succeeds()
    {
        var command = new UpdateUserCommand(
            1, "Name", null, UserRole.Student, UserStatus.Active, new DateTimeOffset(2026, 5, 1, 8, 0, 0, TimeSpan.Zero));

        var result = _validator.Validate(command);

        Assert.True(result.IsValid);
    }

    [Fact]
    public void Validate_WhenExpectedUpdatedAtMissing_Fails()
    {
        var command = new UpdateUserCommand(1, "Name", null, UserRole.Student, UserStatus.Active, default);

        var result = _validator.Validate(command);

        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, e => e.PropertyName == nameof(UpdateUserCommand.ExpectedUpdatedAt));
    }
}
