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

    [Theory]
    [InlineData(NotificationType.MentorAssigned, "classes")]
    [InlineData(NotificationType.AssignmentScheduleFailed, "assignments")]
    public async Task GetNotifications_NewBusinessTypes_AppearInTheirCategoryNotSystem(NotificationType type, string category)
    {
        // Arrange
        _notifications.Add(new Notification
        {
            Id = 1,
            UserId = _student.Id,
            Type = type,
            Title = "Business notice",
            CreatedAt = DateTimeOffset.UtcNow.AddMinutes(-1)
        });
        var handler = new GetNotificationsQueryHandler(_context.Object, _currentUser.Object);

        // Act
        var inCategory = await handler.Handle(new GetNotificationsQuery(Category: category), CancellationToken.None);
        var inSystem = await handler.Handle(new GetNotificationsQuery(Category: "system"), CancellationToken.None);

        // Assert
        Assert.Equal(1, Assert.Single(inCategory.Items).Id);
        Assert.Empty(inSystem.Items);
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
    public async Task MarkAllNotificationsAsRead_DelegatesToSingleSetBasedUpdateForCurrentUser()
    {
        // Arrange
        _context.Setup(c => c.MarkAllNotificationsAsReadAsync(_student.Id, It.IsAny<CancellationToken>()))
            .ReturnsAsync(2);

        var handler = new MarkAllNotificationsAsReadCommandHandler(_context.Object, _currentUser.Object);

        // Act
        var result = await handler.Handle(new MarkAllNotificationsAsReadCommand(), CancellationToken.None);

        // Assert — one set-based UPDATE scoped to the actor replaces per-row tracking;
        // no tracked SaveChanges is needed and other users stay untouched.
        Assert.Equal(2, result);
        _context.Verify(c => c.MarkAllNotificationsAsReadAsync(_student.Id, It.IsAny<CancellationToken>()), Times.Once);
        _context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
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

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("all")]
    [InlineData("classes")]
    [InlineData("Assignments")]
    [InlineData(" system ")]
    public void Validator_KnownOrMissingCategory_IsValid(string? category)
    {
        var validator = new GetNotificationsQueryValidator();

        var result = validator.Validate(new GetNotificationsQuery(Category: category));

        Assert.True(result.IsValid);
    }

    [Theory]
    [InlineData("grades")]
    [InlineData("class")]
    [InlineData("<script>")]
    public void Validator_UnknownCategory_IsRejected(string category)
    {
        var validator = new GetNotificationsQueryValidator();

        var result = validator.Validate(new GetNotificationsQuery(Category: category));

        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, e => e.PropertyName == nameof(GetNotificationsQuery.Category));
    }
}
