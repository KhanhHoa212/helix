using Helix.Application.Features.Users.Commands.CreateUser;
using Helix.Domain.Enums;

namespace Helix.UnitTests.Features.Users;

public class CreateUserCommandValidatorTests
{
    private readonly CreateUserCommandValidator _validator = new();

    [Fact]
    public void Validate_WithValidCommand_Succeeds()
    {
        // Arrange
        var command = new CreateUserCommand("New Mentor", "mentor@helix.com", "Secret@123", UserRole.Mentor);

        // Act
        var result = _validator.Validate(command);

        // Assert
        Assert.True(result.IsValid);
    }

    [Fact]
    public void Validate_WhenEmailInvalid_Fails()
    {
        // Arrange
        var command = new CreateUserCommand("New Mentor", "not-an-email", "Secret@123", UserRole.Mentor);

        // Act
        var result = _validator.Validate(command);

        // Assert
        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, e => e.PropertyName == nameof(CreateUserCommand.Email));
    }

    [Fact]
    public void Validate_WhenPasswordTooShort_Fails()
    {
        // Arrange
        var command = new CreateUserCommand("New Mentor", "mentor@helix.com", "short", UserRole.Mentor);

        // Act
        var result = _validator.Validate(command);

        // Assert
        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, e => e.PropertyName == nameof(CreateUserCommand.Password));
    }

    [Fact]
    public void Validate_WhenRoleUndefined_Fails()
    {
        // Arrange
        var command = new CreateUserCommand("New Mentor", "mentor@helix.com", "Secret@123", (UserRole)999);

        // Act
        var result = _validator.Validate(command);

        // Assert
        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, e => e.PropertyName == nameof(CreateUserCommand.Role));
    }
}
