using Helix.Application.Features.Users.Commands.ChangeUserRole;
using Helix.Domain.Enums;

namespace Helix.UnitTests.Features.Users;

public class ChangeUserRoleCommandValidatorTests
{
    private readonly ChangeUserRoleCommandValidator _validator = new();

    [Fact]
    public void Validate_WithValidRole_Succeeds()
    {
        // Arrange
        var command = new ChangeUserRoleCommand(1, UserRole.Coordinator);

        // Act
        var result = _validator.Validate(command);

        // Assert
        Assert.True(result.IsValid);
    }

    [Fact]
    public void Validate_WhenRoleUndefined_Fails()
    {
        // Arrange
        var command = new ChangeUserRoleCommand(1, (UserRole)999);

        // Act
        var result = _validator.Validate(command);

        // Assert
        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, e => e.PropertyName == nameof(ChangeUserRoleCommand.Role));
    }
}
