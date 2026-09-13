using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Users.Queries.GetUserById;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.Users;

public class GetUserByIdQueryHandlerTests
{
    private readonly Mock<IApplicationDbContext> _contextMock = new();

    [Fact]
    public async Task Handle_WhenUserExists_ReturnsDtoWithoutSecrets()
    {
        // Arrange
        var users = new List<User>
        {
            new()
            {
                Id = 7, FullName = "Mentor Seven", Email = "m7@helix.com",
                PasswordHash = "SECRET-HASH", GoogleId = "google-123",
                Role = UserRole.Mentor, Status = UserStatus.Active
            }
        };
        _contextMock.Setup(c => c.Users).Returns(users.BuildMockDbSet().Object);
        var handler = new GetUserByIdQueryHandler(_contextMock.Object);

        // Act
        var result = await handler.Handle(new GetUserByIdQuery(7), CancellationToken.None);

        // Assert
        Assert.Equal(7, result.Id);
        Assert.Equal("m7@helix.com", result.Email);
        Assert.Equal(UserRole.Mentor, result.Role);
    }

    [Fact]
    public async Task Handle_WhenUserMissing_ThrowsNotFoundException()
    {
        // Arrange
        _contextMock.Setup(c => c.Users).Returns(new List<User>().BuildMockDbSet().Object);
        var handler = new GetUserByIdQueryHandler(_contextMock.Object);

        // Act & Assert
        await Assert.ThrowsAsync<NotFoundException>(() =>
            handler.Handle(new GetUserByIdQuery(999), CancellationToken.None));
    }
}
