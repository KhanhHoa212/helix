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

    private long _nextNotificationId = 1;

    public AppNotificationPublisherTests()
    {
        _clockMock.SetupGet(c => c.UtcNow).Returns(_utcNow);
        var notifSet = MockDbSetFactory.Create(_notifications);
        _contextMock.SetupGet(c => c.Notifications).Returns(notifSet.Object);
        _contextMock.Setup(c => c.Notifications.Add(It.IsAny<Notification>()))
            .Callback<Notification>(n => _notifications.Add(n));
        _contextMock.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .Callback(() =>
            {
                foreach (var n in _notifications.Where(x => x.Id == 0))
                {
                    n.Id = _nextNotificationId++;
                }
            })
            .ReturnsAsync(1);
    }

    [Fact]
    public async Task Enqueue_SingleUser_AddsEntityAndDispatchesRealtimeWithAccurateId()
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

        // Before save and dispatch, realtime service has not been called
        _realtimeMock.Verify(r => r.PushNotificationAsync(It.IsAny<long>(), It.IsAny<NotificationDto>(), It.IsAny<CancellationToken>()), Times.Never);

        // Simulate DB save which assigns identity ID
        await _contextMock.Object.SaveChangesAsync(CancellationToken.None);
        Assert.True(entity.Id > 0);

        // After dispatch
        await publisher.DispatchQueuedRealtimeAsync(CancellationToken.None);

        _realtimeMock.Verify(r => r.PushNotificationAsync(
            10,
            It.Is<NotificationDto>(d => d.Id == entity.Id && d.Type == NotificationType.SessionChanged && d.Title == "Title 1" && d.LinkUrl == "/student/timetable"),
            It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task EnqueueMany_DeduplicatesAndDispatchesRealtimePerUserWithDistinctIds()
    {
        var publisher = new AppNotificationPublisher(
            _contextMock.Object, _clockMock.Object, _loggerMock.Object, _realtimeMock.Object);

        publisher.EnqueueMany([10, 20, 10, 0, -1, 30], NotificationType.SessionCancelled, "Cancel", "Reason", "/student/timetable");

        Assert.Equal(3, _notifications.Count);
        Assert.Contains(_notifications, n => n.UserId == 10);
        Assert.Contains(_notifications, n => n.UserId == 20);
        Assert.Contains(_notifications, n => n.UserId == 30);

        // Simulate DB save which assigns unique IDs per user
        await _contextMock.Object.SaveChangesAsync(CancellationToken.None);

        var notif10 = _notifications.Single(n => n.UserId == 10);
        var notif20 = _notifications.Single(n => n.UserId == 20);
        var notif30 = _notifications.Single(n => n.UserId == 30);
        Assert.True(notif10.Id > 0);
        Assert.True(notif20.Id > 0);
        Assert.True(notif30.Id > 0);
        Assert.NotEqual(notif10.Id, notif20.Id);
        Assert.NotEqual(notif20.Id, notif30.Id);

        await publisher.DispatchQueuedRealtimeAsync(CancellationToken.None);

        _realtimeMock.Verify(r => r.PushNotificationAsync(
            10,
            It.Is<NotificationDto>(d => d.Id == notif10.Id && d.Type == NotificationType.SessionCancelled),
            It.IsAny<CancellationToken>()), Times.Once);
        _realtimeMock.Verify(r => r.PushNotificationAsync(
            20,
            It.Is<NotificationDto>(d => d.Id == notif20.Id && d.Type == NotificationType.SessionCancelled),
            It.IsAny<CancellationToken>()), Times.Once);
        _realtimeMock.Verify(r => r.PushNotificationAsync(
            30,
            It.Is<NotificationDto>(d => d.Id == notif30.Id && d.Type == NotificationType.SessionCancelled),
            It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task DispatchQueuedRealtimeAsync_WhenNotSavedToDb_SkipsWithoutEmittingZeroId()
    {
        var publisher = new AppNotificationPublisher(
            _contextMock.Object, _clockMock.Object, _loggerMock.Object, _realtimeMock.Object);

        publisher.Enqueue(10, NotificationType.SessionChanged, "Unsaved", "Content", "/student/timetable");

        // Notice: SaveChangesAsync is deliberately NOT called, so entity.Id remains 0
        await publisher.DispatchQueuedRealtimeAsync(CancellationToken.None);

        // Must NOT emit any DTO with Id = 0
        _realtimeMock.Verify(r => r.PushNotificationAsync(It.IsAny<long>(), It.IsAny<NotificationDto>(), It.IsAny<CancellationToken>()), Times.Never);
        _realtimeMock.Verify(r => r.PushNotificationsAsync(It.IsAny<IEnumerable<long>>(), It.IsAny<NotificationDto>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task DispatchQueuedRealtimeAsync_WhenRealtimeThrows_CatchesAndLogsWithoutThrowing()
    {
        _realtimeMock.Setup(r => r.PushNotificationAsync(It.IsAny<long>(), It.IsAny<NotificationDto>(), It.IsAny<CancellationToken>()))
            .ThrowsAsync(new InvalidOperationException("SignalR disconnected"));

        var publisher = new AppNotificationPublisher(
            _contextMock.Object, _clockMock.Object, _loggerMock.Object, _realtimeMock.Object);

        publisher.Enqueue(10, NotificationType.SubmissionReceived, "Sub", "Content", "/mentor/grading");
        await _contextMock.Object.SaveChangesAsync(CancellationToken.None);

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
        var notif = _notifications[0];
        Assert.True(notif.Id > 0);
        _contextMock.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
        _realtimeMock.Verify(r => r.PushNotificationAsync(
            5,
            It.Is<NotificationDto>(d => d.Id == notif.Id && d.Type == NotificationType.MaterialAdded),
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

    [Theory]
    [InlineData("javascript:alert(1)")]
    [InlineData("data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==")]
    [InlineData("vbscript:msgbox(1)")]
    [InlineData("file:///etc/passwd")]
    [InlineData("//attacker.com/exploit")]
    [InlineData("/\\attacker.com/exploit")]
    [InlineData("\\\\attacker.com\\exploit")]
    [InlineData("https://safe.com\u0000/injected")]
    [InlineData("http://insecure-site.com/exploit")]
    // Notifications point only to HELIX pages: any absolute URL is dropped (open redirect, and links such
    // as an online room URL would bypass the page's own rules, e.g. BR-18).
    [InlineData("https://meet.google.com/abc-defg-hij")]
    [InlineData("https://attacker.example/phish")]
    [InlineData("http://localhost:5173/auth/callback")]
    [InlineData("http://127.0.0.1:5173/auth/callback")]
    [InlineData("student/assignments/42")]
    [InlineData("/student/ttacker")]
    public void Enqueue_WithDangerousOrMalformedUrl_SanitizesLinkUrlToNull(string unsafeUrl)
    {
        var publisher = new AppNotificationPublisher(
            _contextMock.Object, _clockMock.Object, _loggerMock.Object, _realtimeMock.Object);

        publisher.Enqueue(10, NotificationType.System, "Warning", "Body", unsafeUrl);

        var notif = Assert.Single(_notifications);
        Assert.Null(notif.LinkUrl);
    }

    [Theory]
    [InlineData("/student/assignments/42", "/student/assignments/42")]
    [InlineData("/coordinator/classes?id=5#sessions", "/coordinator/classes?id=5#sessions")]
    [InlineData("  /student/grades  ", "/student/grades")]
    public void Enqueue_WithSafeUrl_PreservesLinkUrl(string inputUrl, string expectedUrl)
    {
        var publisher = new AppNotificationPublisher(
            _contextMock.Object, _clockMock.Object, _loggerMock.Object, _realtimeMock.Object);

        publisher.Enqueue(10, NotificationType.System, "Info", "Body", inputUrl);

        var notif = Assert.Single(_notifications);
        Assert.Equal(expectedUrl, notif.LinkUrl);
    }

    [Fact]
    public async Task DispatchQueuedRealtimeAsync_WhenCancellationTokenAlreadyCancelled_SuppressesExceptionGracefully()
    {
        var publisher = new AppNotificationPublisher(
            _contextMock.Object, _clockMock.Object, _loggerMock.Object, _realtimeMock.Object);

        publisher.Enqueue(10, NotificationType.SessionChanged, "Title", "Content", "/student/timetable");
        await _contextMock.Object.SaveChangesAsync(CancellationToken.None);

        using var cts = new CancellationTokenSource();
        cts.Cancel();

        // Must not throw OperationCanceledException; DB changes remain committed and caller is not failed
        var exception = await Record.ExceptionAsync(() => publisher.DispatchQueuedRealtimeAsync(cts.Token));
        Assert.Null(exception);
        _realtimeMock.Verify(r => r.PushNotificationAsync(It.IsAny<long>(), It.IsAny<NotificationDto>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task DispatchQueuedRealtimeAsync_WhenCancelledDuringRealtimePush_SuppressesExceptionGracefully()
    {
        using var cts = new CancellationTokenSource();

        _realtimeMock.Setup(r => r.PushNotificationAsync(It.IsAny<long>(), It.IsAny<NotificationDto>(), It.IsAny<CancellationToken>()))
            .Returns<long, NotificationDto, CancellationToken>((_, _, token) =>
            {
                cts.Cancel();
                token.ThrowIfCancellationRequested();
                return Task.CompletedTask;
            });

        var publisher = new AppNotificationPublisher(
            _contextMock.Object, _clockMock.Object, _loggerMock.Object, _realtimeMock.Object);

        publisher.Enqueue(10, NotificationType.SessionChanged, "Title", "Content", "/student/timetable");
        await _contextMock.Object.SaveChangesAsync(CancellationToken.None);

        var exception = await Record.ExceptionAsync(() => publisher.DispatchQueuedRealtimeAsync(cts.Token));
        Assert.Null(exception);
    }

    [Fact]
    public void Enqueue_WithTextOverColumnLimits_ShortensTitleAndContentWithEllipsis()
    {
        var publisher = new AppNotificationPublisher(
            _contextMock.Object, _clockMock.Object, _loggerMock.Object, _realtimeMock.Object);
        var longTitle = new string('T', AppNotificationPublisher.MaxTitleLength + 40);
        var longContent = new string('C', AppNotificationPublisher.MaxContentLength + 95);

        publisher.Enqueue(10, NotificationType.Enrollment, longTitle, longContent, "/hope-school-rep/students");

        var notif = Assert.Single(_notifications);
        Assert.Equal(AppNotificationPublisher.MaxTitleLength, notif.Title.Length);
        Assert.EndsWith("…", notif.Title);
        Assert.Equal(AppNotificationPublisher.MaxContentLength, notif.Content!.Length);
        Assert.EndsWith("…", notif.Content);
    }

    [Fact]
    public void EnqueueMany_WithContentOverLimit_ShortensContentForEveryRecipient()
    {
        var publisher = new AppNotificationPublisher(
            _contextMock.Object, _clockMock.Object, _loggerMock.Object, _realtimeMock.Object);
        var longContent = new string('C', AppNotificationPublisher.MaxContentLength * 2);

        publisher.EnqueueMany([1, 2], NotificationType.Enrollment, "Title", longContent, null);

        Assert.Equal(2, _notifications.Count);
        Assert.All(_notifications, n =>
        {
            Assert.Equal("Title", n.Title);
            Assert.True(n.Content!.Length <= AppNotificationPublisher.MaxContentLength);
            Assert.EndsWith("…", n.Content);
        });
    }

    [Fact]
    public void Enqueue_WithTextWithinLimits_KeepsTitleAndContentUnchanged()
    {
        var publisher = new AppNotificationPublisher(
            _contextMock.Object, _clockMock.Object, _loggerMock.Object, _realtimeMock.Object);
        var exactTitle = new string('T', AppNotificationPublisher.MaxTitleLength);
        var exactContent = new string('C', AppNotificationPublisher.MaxContentLength);

        publisher.Enqueue(10, NotificationType.System, exactTitle, exactContent, null);
        publisher.Enqueue(11, NotificationType.System, "Title", null, null);

        Assert.Equal(exactTitle, _notifications[0].Title);
        Assert.Equal(exactContent, _notifications[0].Content);
        Assert.Null(_notifications[1].Content);
    }

    [Fact]
    public void Enqueue_WhenCutFallsInsideSurrogatePair_DoesNotLeaveLoneSurrogate()
    {
        var publisher = new AppNotificationPublisher(
            _contextMock.Object, _clockMock.Object, _loggerMock.Object, _realtimeMock.Object);
        // The emoji (2 UTF-16 units) straddles the cut point at MaxContentLength - 1.
        var content = new string('C', AppNotificationPublisher.MaxContentLength - 2) + "😀" + "tail";

        publisher.Enqueue(10, NotificationType.System, "Title", content, null);

        var notif = Assert.Single(_notifications);
        Assert.True(notif.Content!.Length <= AppNotificationPublisher.MaxContentLength);
        Assert.DoesNotContain(notif.Content, char.IsSurrogate);
        Assert.EndsWith("…", notif.Content);
    }

    [Fact]
    public void Enqueue_SameUserTypeAndLinkTwice_KeepsOneRowWithLatestText()
    {
        var publisher = new AppNotificationPublisher(
            _contextMock.Object, _clockMock.Object, _loggerMock.Object, _realtimeMock.Object);

        publisher.Enqueue(10, NotificationType.GradeReturned, "First", "Old content", "/student/assignments/5");
        publisher.EnqueueMany([10, 11], NotificationType.GradeReturned, "Second", "New content", "/student/assignments/5");

        Assert.Equal(2, _notifications.Count);
        var forTen = Assert.Single(_notifications, n => n.UserId == 10);
        Assert.Equal("Second", forTen.Title);
        Assert.Equal("New content", forTen.Content);
        Assert.Single(_notifications, n => n.UserId == 11);
    }

    [Fact]
    public void Enqueue_DifferentLinkOrType_KeepsSeparateRows()
    {
        var publisher = new AppNotificationPublisher(
            _contextMock.Object, _clockMock.Object, _loggerMock.Object, _realtimeMock.Object);

        publisher.Enqueue(10, NotificationType.GradeReturned, "A", null, "/student/assignments/5");
        publisher.Enqueue(10, NotificationType.GradeReturned, "B", null, "/student/assignments/6");
        publisher.Enqueue(10, NotificationType.NewAssignment, "C", null, "/student/assignments/5");

        Assert.Equal(3, _notifications.Count);
    }

    [Fact]
    public async Task Enqueue_AfterDispatch_CreatesNewRow()
    {
        var publisher = new AppNotificationPublisher(
            _contextMock.Object, _clockMock.Object, _loggerMock.Object, _realtimeMock.Object);

        publisher.Enqueue(10, NotificationType.GradeReturned, "A", null, "/x");
        await _contextMock.Object.SaveChangesAsync(CancellationToken.None);
        await publisher.DispatchQueuedRealtimeAsync(CancellationToken.None);
        publisher.Enqueue(10, NotificationType.GradeReturned, "B", null, "/x");

        Assert.Equal(2, _notifications.Count);
    }
}

