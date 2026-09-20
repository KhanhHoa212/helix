using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Users.Queries.GetUserSummary;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.Users;

public class GetUserSummaryQueryHandlerTests
{
    private readonly Mock<IApplicationDbContext> _contextMock = new();

    private static List<User> Users() =>
    [
        new() { Id = 1, FullName = "Admin", Email = "a@helix.com", Role = UserRole.Admin, Status = UserStatus.Active },
        new() { Id = 2, FullName = "Coordinator", Email = "c@helix.com", Role = UserRole.Coordinator, Status = UserStatus.Active },
        new() { Id = 3, FullName = "Mentor", Email = "m@helix.com", Role = UserRole.Mentor, Status = UserStatus.Inactive },
        new() { Id = 4, FullName = "Student One", Email = "s1@helix.com", Role = UserRole.Student, Status = UserStatus.Active },
        new() { Id = 5, FullName = "Student Two", Email = "s2@helix.com", Role = UserRole.Student, Status = UserStatus.Pending },
        new() { Id = 6, FullName = "Rep", Email = "h@helix.com", Role = UserRole.HopeSchoolRepresentative, Status = UserStatus.Active },
    ];

    private GetUserSummaryQueryHandler Arrange(List<User>? users = null)
    {
        _contextMock.Setup(c => c.Users).Returns((users ?? Users()).BuildMockDbSet().Object);
        return new GetUserSummaryQueryHandler(_contextMock.Object);
    }

    [Fact]
    public async Task Handle_WithMixedUsers_ReturnsSingleShotCounters()
    {
        // Arrange
        var handler = Arrange();

        // Act
        var result = await handler.Handle(new GetUserSummaryQuery(), CancellationToken.None);

        // Assert — one query feeds every dashboard counter.
        Assert.Equal(6, result.TotalUsers);
        Assert.Equal(4, result.ActiveUsers);
        Assert.Equal(1, result.PendingUsers);
        Assert.Equal(1, result.InactiveUsers);
        Assert.Equal(1, result.AdminCount);
        Assert.Equal(1, result.CoordinatorCount);
        Assert.Equal(1, result.MentorCount);
        Assert.Equal(2, result.StudentCount);
        Assert.Equal(1, result.HopeSchoolRepresentativeCount);
    }

    [Fact]
    public async Task Handle_WhenNoUsers_ReturnsZeroCounters()
    {
        // Arrange
        var handler = Arrange(new List<User>());

        // Act
        var result = await handler.Handle(new GetUserSummaryQuery(), CancellationToken.None);

        // Assert
        Assert.Equal(0, result.TotalUsers);
        Assert.Equal(0, result.ActiveUsers);
        Assert.Equal(0, result.StudentCount);
    }
}
