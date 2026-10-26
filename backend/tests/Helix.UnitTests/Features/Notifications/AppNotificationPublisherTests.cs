using Helix.Application.Common.Notifications;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Notifications.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Microsoft.Extensions.Logging;
using Moq;
using Xunit;

namespace Helix.UnitTests.Features.Notifications;

public class AppNotificationPublisherTests
{
    private readonly Mock<IApplicationDbContext> _contextMock = new();
    private readonly Mock<IDateTimeService> _clockMock = new();
    private readonly Mock<INotificationRealtimeService> _realtimeMock = new();
    private readonly Mock<ILogger<AppNotificationPublisher>> _loggerMock = new();
    private readonly List<Notification> _notifications = [];
    private readonly DateTime _utcNow = new(2026, 10, 23, 15, 0, 0, DateTimeKind.Utc);

    public AppNotificationPublisherTests()
    {
        _clockMock.SetupGet(c => c.UtcNow).Returns(_utcNow);
        var notifSet = MockDbSetFactory.Create(_notifications);
        _contextMock.SetupGet(c => c.Notifications).Returns(notifSet.Object);
        _contextMock.Setup(c => c.Notifications.Add(It.IsAny<Notification>()))
            .Callback<Notification>(n => _notifications.Add(n));
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .ReturnsAsync(1);
    }

    [Fact]
    public async Task Enqueue_SingleUser_AddsEntityAndDispatchesRealtime()
    {
        var publisher = new AppNotificationPublisher(
            _contextMock.Object, _clockMock.Object, _loggerMock.Object, _realtimeMock.Object);

        publisher.Enqueue(10, NotificationType.SessionChanged, "Title 1", "Content 1", "/student/timetable");

        Assert.Single(_notifications);
        var entity = _notifications[0];
        Assert.Equal(10, entity.UserId);
        Assert.Equal(NotificationType.SessionChanged, entity.Type);
        Assert.Equal("Title 1", entity.Title);
        Assert.Equal("Content 1", entity.Content);
        Assert.Equal("/student/timetable", entity.LinkUrl);
        Assert.False(entity.IsRead);

        // Before dispatch, realtime service has not been called
        _realtimeMock.Verify(r => r.PushNotificationAsync(It.IsAny<long>(), It.IsAny<NotificationDto>(), It.IsAny<CancellationToken>()), Times.Never);

        // After dispatch
        await publisher.DispatchQueuedRealtimeAsync(CancellationToken.None);

        _realtimeMock.Verify(r => r.PushNotificationAsync(
            10,
            It.Is<NotificationDto>(d => d.Type == NotificationType.SessionChanged && d.Title == "Title 1" && d.LinkUrl == "/student/timetable"),
            It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task EnqueueMany_DeduplicatesAndFiltersNonPositiveIds()
    {
        var publisher = new AppNotificationPublisher(
            _contextMock.Object, _clockMock.Object, _loggerMock.Object, _realtimeMock.Object);

        publisher.EnqueueMany([10, 20, 10, 0, -1, 30], NotificationType.SessionCancelled, "Cancel", "Reason", "/student/timetable");

        Assert.Equal(3, _notifications.Count);
        Assert.Contains(_notifications, n => n.UserId == 10);
        Assert.Contains(_notifications, n => n.UserId == 20);
        Assert.Contains(_notifications, n => n.UserId == 30);

        await publisher.DispatchQueuedRealtimeAsync(CancellationToken.None);

        _realtimeMock.Verify(r => r.PushNotificationsAsync(
            It.Is<IEnumerable<long>>(ids => ids.Count() == 3 && ids.Contains(10) && ids.Contains(20) && ids.Contains(30)),
            It.Is<NotificationDto>(d => d.Type == NotificationType.SessionCancelled),
            It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task DispatchQueuedRealtimeAsync_WhenRealtimeThrows_CatchesAndLogsWithoutThrowing()
    {
        _realtimeMock.Setup(r => r.PushNotificationAsync(It.IsAny<long>(), It.IsAny<NotificationDto>(), It.IsAny<CancellationToken>()))
            .ThrowsAsync(new InvalidOperationException("SignalR disconnected"));

        var publisher = new AppNotificationPublisher(
            _contextMock.Object, _clockMock.Object, _loggerMock.Object, _realtimeMock.Object);

        publisher.Enqueue(10, NotificationType.SubmissionReceived, "Sub", "Content", "/mentor/grading");

        // Should not throw
        await publisher.DispatchQueuedRealtimeAsync(CancellationToken.None);

        Assert.Single(_notifications);
    }

    [Fact]
    public async Task PublishAndSaveAsync_EnqueuesSavesAndDispatches()
    {
        var publisher = new AppNotificationPublisher(
            _contextMock.Object, _clockMock.Object, _loggerMock.Object, _realtimeMock.Object);

        await publisher.PublishAndSaveAsync(5, NotificationType.MaterialAdded, "Material", "New", "/student/courses");

        Assert.Single(_notifications);
        _contextMock.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
        _realtimeMock.Verify(r => r.PushNotificationAsync(
            5,
            It.Is<NotificationDto>(d => d.Type == NotificationType.MaterialAdded),
            It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task PublishAndSaveAsync_WhenSaveChangesThrows_DoesNotDispatchRealtime()
    {
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .ThrowsAsync(new Microsoft.EntityFrameworkCore.DbUpdateException("DB error", new Exception()));

        var publisher = new AppNotificationPublisher(
            _contextMock.Object, _clockMock.Object, _loggerMock.Object, _realtimeMock.Object);

        await Assert.ThrowsAsync<Microsoft.EntityFrameworkCore.DbUpdateException>(() =>
            publisher.PublishAndSaveAsync(5, NotificationType.MaterialAdded, "Material", "New", "/student/courses"));

        _realtimeMock.Verify(r => r.PushNotificationAsync(It.IsAny<long>(), It.IsAny<NotificationDto>(), It.IsAny<CancellationToken>()), Times.Never);
        _realtimeMock.Verify(r => r.PushNotificationsAsync(It.IsAny<IEnumerable<long>>(), It.IsAny<NotificationDto>(), It.IsAny<CancellationToken>()), Times.Never);
    }
}
