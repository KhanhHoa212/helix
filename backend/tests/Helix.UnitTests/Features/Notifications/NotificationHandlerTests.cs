using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Notifications.Commands.MarkAllNotificationsAsRead;
using Helix.Application.Features.Notifications.Commands.MarkNotificationAsRead;
using Helix.Application.Features.Notifications.Queries.GetNotifications;
using Helix.Application.Features.Notifications.Queries.GetUnreadNotificationCount;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Moq;
using Xunit;

namespace Helix.UnitTests.Features.Notifications;

public class NotificationHandlerTests
{
    private readonly Mock<IApplicationDbContext> _context = new();
    private readonly Mock<ICurrentUserService> _currentUser = new();

    private readonly List<User> _users = [];
    private readonly List<Notification> _notifications = [];
    private readonly User _student;

    public NotificationHandlerTests()
    {
        _student = new User
        {
            Id = 100,
            FullName = "Nguyen Van A",
            Email = "student@example.com",
            Role = UserRole.Student,
            Status = UserStatus.Active
        };
        _users.Add(_student);

        _currentUser.Setup(s => s.UserId).Returns(_student.Id.ToString());
        _currentUser.Setup(s => s.Email).Returns(_student.Email);
        _currentUser.Setup(s => s.IsAuthenticated).Returns(true);

        var userSet = MockDbSetFactory.Create(_users);
        var notificationSet = MockDbSetFactory.Create(_notifications);

        _context.Setup(c => c.Users).Returns(userSet.Object);
        _context.Setup(c => c.Notifications).Returns(notificationSet.Object);
    }

    [Fact]
    public async Task GetNotifications_ReturnsOnlyCurrentUserNotifications_WithCorrectPaging()
    {
        // Arrange
        _notifications.Add(new Notification
        {
            Id = 1,
            UserId = _student.Id,
            Type = NotificationType.Enrollment,
            Title = "Lớp học mới",
            IsRead = false,
            CreatedAt = DateTimeOffset.UtcNow.AddMinutes(-10)
        });
        _notifications.Add(new Notification
        {
            Id = 2,
            UserId = _student.Id,
            Type = NotificationType.GradeReturned,
            Title = "Đã có điểm",
            IsRead = true,
            CreatedAt = DateTimeOffset.UtcNow.AddMinutes(-5)
        });
        _notifications.Add(new Notification
        {
            Id = 3,
            UserId = 999, // Another user
            Type = NotificationType.System,
            Title = "Thông báo khác",
            IsRead = false,
            CreatedAt = DateTimeOffset.UtcNow
        });

        var handler = new GetNotificationsQueryHandler(_context.Object, _currentUser.Object);

        // Act
        var result = await handler.Handle(new GetNotificationsQuery(PageNumber: 1, PageSize: 10), CancellationToken.None);

        // Assert
        Assert.Equal(2, result.TotalCount);
        Assert.Equal(2, result.Items.Count);
        Assert.Equal(2, result.Items[0].Id); // Most recent first
        Assert.Equal(1, result.Items[1].Id);
    }

    [Fact]
    public async Task GetNotifications_FiltersByCategory()
    {
        // Arrange
        _notifications.Add(new Notification
        {
            Id = 1,
            UserId = _student.Id,
            Type = NotificationType.Enrollment,
            Title = "Xếp lớp",
            CreatedAt = DateTimeOffset.UtcNow.AddMinutes(-10)
        });
        _notifications.Add(new Notification
        {
            Id = 2,
            UserId = _student.Id,
            Type = NotificationType.GradeReturned,
            Title = "Chấm điểm",
            CreatedAt = DateTimeOffset.UtcNow.AddMinutes(-5)
        });

        var handler = new GetNotificationsQueryHandler(_context.Object, _currentUser.Object);

        // Act: Filter by classes
        var classResult = await handler.Handle(new GetNotificationsQuery(Category: "classes"), CancellationToken.None);
        // Act: Filter by assignments
        var assignResult = await handler.Handle(new GetNotificationsQuery(Category: "assignments"), CancellationToken.None);

        // Assert
        Assert.Single(classResult.Items);
        Assert.Equal(1, classResult.Items[0].Id);

        Assert.Single(assignResult.Items);
        Assert.Equal(2, assignResult.Items[0].Id);
    }

    [Fact]
    public async Task GetUnreadNotificationCount_ReturnsAccurateCount()
    {
        // Arrange
        _notifications.Add(new Notification { Id = 1, UserId = _student.Id, IsRead = false });
        _notifications.Add(new Notification { Id = 2, UserId = _student.Id, IsRead = true });
        _notifications.Add(new Notification { Id = 3, UserId = _student.Id, IsRead = false });
        _notifications.Add(new Notification { Id = 4, UserId = 999, IsRead = false }); // Other user

        var handler = new GetUnreadNotificationCountQueryHandler(_context.Object, _currentUser.Object);

        // Act
        var result = await handler.Handle(new GetUnreadNotificationCountQuery(), CancellationToken.None);

        // Assert
        Assert.Equal(2, result.Count);
    }

    [Fact]
    public async Task MarkNotificationAsRead_ExistingNotification_MarksAsRead()
    {
        // Arrange
        var notification = new Notification { Id = 1, UserId = _student.Id, IsRead = false };
        _notifications.Add(notification);

        var handler = new MarkNotificationAsReadCommandHandler(_context.Object, _currentUser.Object);

        // Act
        var result = await handler.Handle(new MarkNotificationAsReadCommand(1), CancellationToken.None);

        // Assert
        Assert.True(result);
        Assert.True(notification.IsRead);
        _context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task MarkNotificationAsRead_NotFoundOrDifferentUser_ThrowsNotFoundException()
    {
        // Arrange: notification belongs to another user
        _notifications.Add(new Notification { Id = 1, UserId = 999, IsRead = false });

        var handler = new MarkNotificationAsReadCommandHandler(_context.Object, _currentUser.Object);

        // Act & Assert
        await Assert.ThrowsAsync<NotFoundException>(() =>
            handler.Handle(new MarkNotificationAsReadCommand(1), CancellationToken.None));
    }

    [Fact]
    public async Task MarkAllNotificationsAsRead_MarksAllCurrentUserUnreadNotifications()
    {
        // Arrange
        var n1 = new Notification { Id = 1, UserId = _student.Id, IsRead = false };
        var n2 = new Notification { Id = 2, UserId = _student.Id, IsRead = false };
        var n3 = new Notification { Id = 3, UserId = _student.Id, IsRead = true };
        var n4 = new Notification { Id = 4, UserId = 999, IsRead = false };
        _notifications.AddRange([n1, n2, n3, n4]);

        var handler = new MarkAllNotificationsAsReadCommandHandler(_context.Object, _currentUser.Object);

        // Act
        var result = await handler.Handle(new MarkAllNotificationsAsReadCommand(), CancellationToken.None);

        // Assert
        Assert.Equal(2, result);
        Assert.True(n1.IsRead);
        Assert.True(n2.IsRead);
        Assert.False(n4.IsRead); // untouched
        _context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public void Validator_RejectsInvalidPageParameters()
    {
        var validator = new GetNotificationsQueryValidator();

        var invalidZeroPage = validator.Validate(new GetNotificationsQuery(PageNumber: 0));
        var invalidPageSize = validator.Validate(new GetNotificationsQuery(PageSize: 150));
        var valid = validator.Validate(new GetNotificationsQuery(PageNumber: 1, PageSize: 20));

        Assert.False(invalidZeroPage.IsValid);
        Assert.False(invalidPageSize.IsValid);
        Assert.True(valid.IsValid);
    }
}
