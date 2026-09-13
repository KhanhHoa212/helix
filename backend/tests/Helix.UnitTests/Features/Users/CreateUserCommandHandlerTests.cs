using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Identity;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Users.Commands.CreateUser;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.Users;

public class CreateUserCommandHandlerTests
{
    private readonly Mock<IApplicationDbContext> _contextMock = new();
    private readonly Mock<IIdentityService> _identityMock = new();
    private readonly CreateUserCommandHandler _handler;

    public CreateUserCommandHandlerTests()
    {
        _handler = new CreateUserCommandHandler(_contextMock.Object, _identityMock.Object);
    }

    [Fact]
    public async Task Handle_WithValidCommand_CreatesActiveUserWithHashedPassword()
    {
        // Arrange
        _contextMock.Setup(c => c.Users).Returns(new List<User>().BuildMockDbSet().Object);
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        _identityMock.Setup(i => i.HashPassword("Secret@123")).Returns("HASHED");

        var command = new CreateUserCommand("New Mentor", "New.Mentor@helix.com", "Secret@123", UserRole.Mentor);

        // Act
        var result = await _handler.Handle(command, CancellationToken.None);

        // Assert
        Assert.Equal("new.mentor@helix.com", result.Email);
        Assert.Equal(UserRole.Mentor, result.Role);
        Assert.Equal(UserStatus.Active, result.Status);
        _identityMock.Verify(i => i.HashPassword("Secret@123"), Times.Once);
        _contextMock.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_WhenEmailAlreadyRegistered_ThrowsConflictException()
    {
        // Arrange
        var users = new List<User>
        {
            new() { Id = 1, Email = "taken@helix.com", Role = UserRole.Student, Status = UserStatus.Active }
        };
        _contextMock.Setup(c => c.Users).Returns(users.BuildMockDbSet().Object);

        var command = new CreateUserCommand("Someone", "TAKEN@helix.com", "Secret@123", UserRole.Student);

        // Act & Assert
        await Assert.ThrowsAsync<ConflictException>(() =>
            _handler.Handle(command, CancellationToken.None));
        _contextMock.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }
}
