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
    [Fact]
    public async Task Handle_WithDefaultSort_OrdersByRoleThenByActiveStatusThenByCreatedAt()
    {
        // Arrange: Mixed list with different roles, statuses, and creation dates
        var now = DateTimeOffset.UtcNow;
        var users = new List<User>
        {
            new() { Id = 1, FullName = "Student Active", Email = "s_act@helix.com", Role = UserRole.Student, Status = UserStatus.Active, CreatedAt = now.AddDays(-1) },
            new() { Id = 2, FullName = "Mentor Inactive", Email = "m_inact@helix.com", Role = UserRole.Mentor, Status = UserStatus.Inactive, CreatedAt = now.AddDays(-2) },
            new() { Id = 3, FullName = "Admin Inactive", Email = "a_inact@helix.com", Role = UserRole.Admin, Status = UserStatus.Inactive, CreatedAt = now.AddDays(-5) },
            new() { Id = 4, FullName = "Admin Active", Email = "a_act@helix.com", Role = UserRole.Admin, Status = UserStatus.Active, CreatedAt = now.AddDays(-3) },
            new() { Id = 5, FullName = "Coordinator Active", Email = "c_act@helix.com", Role = UserRole.Coordinator, Status = UserStatus.Active, CreatedAt = now.AddDays(-1) },
            new() { Id = 6, FullName = "Mentor Active", Email = "m_act@helix.com", Role = UserRole.Mentor, Status = UserStatus.Active, CreatedAt = now.AddDays(-1) },
            new() { Id = 7, FullName = "Hope Rep Active", Email = "h_act@helix.com", Role = UserRole.HopeSchoolRepresentative, Status = UserStatus.Active, CreatedAt = now.AddDays(-1) }
        };

        _contextMock.Setup(c => c.Users).Returns(users.BuildMockDbSet().Object);
        var handler = new GetUsersQueryHandler(_contextMock.Object);

        // Act
        var result = await handler.Handle(new GetUsersQuery(PageSize: 10), CancellationToken.None);

        // Assert:
        // Order:
        // 1. Admin Active (Id 4) -> Admin Inactive (Id 3)
        // 2. Coordinator Active (Id 5)
        // 3. Mentor Active (Id 6) -> Mentor Inactive (Id 2)
        // 4. Student Active (Id 1)
        // 5. Hope Rep Active (Id 7)
        var orderedIds = result.Items.Select(i => i.Id).ToList();
        Assert.Equal(new List<long> { 4, 3, 5, 6, 2, 1, 7 }, orderedIds);
    }

    [Fact]
    public async Task Handle_WithDateFilter_FiltersByCreatedFromAndCreatedTo()
    {
        // Arrange
        var baseDate = new DateTimeOffset(2026, 9, 1, 0, 0, 0, TimeSpan.Zero);
        var users = new List<User>
        {
            new() { Id = 1, FullName = "User Aug", Email = "u1@helix.com", Role = UserRole.Student, Status = UserStatus.Active, CreatedAt = baseDate.AddDays(-10) },
            new() { Id = 2, FullName = "User Sep 5", Email = "u2@helix.com", Role = UserRole.Student, Status = UserStatus.Active, CreatedAt = baseDate.AddDays(4) },
            new() { Id = 3, FullName = "User Sep 10", Email = "u3@helix.com", Role = UserRole.Student, Status = UserStatus.Active, CreatedAt = baseDate.AddDays(9) },
            new() { Id = 4, FullName = "User Sep 20", Email = "u4@helix.com", Role = UserRole.Student, Status = UserStatus.Active, CreatedAt = baseDate.AddDays(19) },
        };

        _contextMock.Setup(c => c.Users).Returns(users.BuildMockDbSet().Object);
        var handler = new GetUsersQueryHandler(_contextMock.Object);

        // Act: filter from Sep 2 to Sep 12
        var result = await handler.Handle(new GetUsersQuery(
            CreatedFrom: baseDate.AddDays(1),
            CreatedTo: baseDate.AddDays(11)
        ), CancellationToken.None);

        // Assert
        Assert.Equal(2, result.TotalCount);
        Assert.Contains(result.Items, u => u.Id == 2);
        Assert.Contains(result.Items, u => u.Id == 3);
    }
}

