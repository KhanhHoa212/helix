using Helix.Application.Features.Sessions.Queries.GetSessionById;

namespace Helix.UnitTests.Features.Sessions;

public class GetSessionByIdQueryValidatorTests
{
    [Fact]
    public async Task GetSessionById_WithPositiveId_PassesValidation()
    {
        // Arrange
        var validator = new GetSessionByIdQueryValidator();

        // Act
        var result = await validator.ValidateAsync(new GetSessionByIdQuery(1));

        // Assert
        Assert.True(result.IsValid);
    }

    [Fact]
    public async Task GetSessionById_WithNonPositiveId_FailsValidation()
    {
        // Arrange
        var validator = new GetSessionByIdQueryValidator();

        // Act
        var result = await validator.ValidateAsync(new GetSessionByIdQuery(0));

        // Assert
        Assert.Contains(result.Errors, error => error.PropertyName == "SessionId");
    }
}
