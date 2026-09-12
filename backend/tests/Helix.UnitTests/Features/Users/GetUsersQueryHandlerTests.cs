using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Users.Queries.GetUsers;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.Users;

public class GetUsersQueryHandlerTests
{
    private readonly Mock<IApplicationDbContext> _contextMock = new();

    private static List<User> UserList() => new()
    {
        new() { Id = 1, FullName = "Admin One", Email = "admin@helix.com", Role = UserRole.Admin, Status = UserStatus.Active },
        new() { Id = 2, FullName = "Mentor One", Email = "mentor1@helix.com", Role = UserRole.Mentor, Status = UserStatus.Active },
        new() { Id = 3, FullName = "Mentor Two", Email = "mentor2@helix.com", Role = UserRole.Mentor, Status = UserStatus.Inactive },
        new() { Id = 4, FullName = "Student One", Email = "student1@helix.com", Role = UserRole.Student, Status = UserStatus.Active },
    };

    [Fact]
    public async Task Handle_WithRoleFilter_ReturnsOnlyMatchingRole()
    {
        // Arrange
        _contextMock.Setup(c => c.Users).Returns(UserList().BuildMockDbSet().Object);
        var handler = new GetUsersQueryHandler(_contextMock.Object);

        // Act
        var result = await handler.Handle(new GetUsersQuery(Role: UserRole.Mentor), CancellationToken.None);

        // Assert
        Assert.Equal(2, result.TotalCount);
        Assert.All(result.Items, item => Assert.Equal(UserRole.Mentor, item.Role));
    }

    [Fact]
    public async Task Handle_WithStatusFilter_ReturnsOnlyMatchingStatus()
    {
        // Arrange
        _contextMock.Setup(c => c.Users).Returns(UserList().BuildMockDbSet().Object);
        var handler = new GetUsersQueryHandler(_contextMock.Object);

        // Act
        var result = await handler.Handle(new GetUsersQuery(Status: UserStatus.Inactive), CancellationToken.None);

        // Assert
        Assert.Equal(1, result.TotalCount);
        Assert.Equal("mentor2@helix.com", result.Items[0].Email);
    }

    [Fact]
    public async Task Handle_WithSearchTerm_MatchesNameOrEmailCaseInsensitively()
    {
        // Arrange
        _contextMock.Setup(c => c.Users).Returns(UserList().BuildMockDbSet().Object);
        var handler = new GetUsersQueryHandler(_contextMock.Object);

        // Act
        var result = await handler.Handle(new GetUsersQuery(SearchTerm: "MENTOR1@"), CancellationToken.None);

        // Assert
        Assert.Equal(1, result.TotalCount);
        Assert.Equal("Mentor One", result.Items[0].FullName);
    }

    [Fact]
    public async Task Handle_WithPagination_ReturnsRequestedPage()
    {
        // Arrange
        _contextMock.Setup(c => c.Users).Returns(UserList().BuildMockDbSet().Object);
        var handler = new GetUsersQueryHandler(_contextMock.Object);

        // Act
        var result = await handler.Handle(new GetUsersQuery(PageNumber: 2, PageSize: 3), CancellationToken.None);

        // Assert
        Assert.Equal(4, result.TotalCount);
        Assert.Single(result.Items);
        Assert.Equal(2, result.PageNumber);
    }
}
