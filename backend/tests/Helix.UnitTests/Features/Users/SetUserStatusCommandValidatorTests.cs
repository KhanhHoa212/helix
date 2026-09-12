using Helix.Application.Features.Users.Commands.SetUserStatus;
using Helix.Domain.Enums;

namespace Helix.UnitTests.Features.Users;

public class SetUserStatusCommandValidatorTests
{
    private readonly SetUserStatusCommandValidator _validator = new();

    [Fact]
    public void Validate_DeactivateRequest_Succeeds()
    {
        // Arrange
        var command = new SetUserStatusCommand(1, UserStatus.Inactive);

        // Act
        var result = _validator.Validate(command);

        // Assert
        Assert.True(result.IsValid);
    }

    [Fact]
    public void Validate_PendingStatus_FailsBecausePendingIsWorkflowManaged()
    {
        // Arrange
        var command = new SetUserStatusCommand(1, UserStatus.Pending);

        // Act
        var result = _validator.Validate(command);

        // Assert
        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, e => e.PropertyName == nameof(SetUserStatusCommand.Status));
    }
}
