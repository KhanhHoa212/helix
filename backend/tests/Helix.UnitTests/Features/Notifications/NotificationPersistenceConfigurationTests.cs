using Helix.Application.Common.Notifications;
using Helix.Domain.Entities;
using Helix.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Helix.UnitTests.Features.Notifications;

public class NotificationPersistenceConfigurationTests
{
    // The publisher shortens text to these limits so an over-long notification never fails the
    // business transaction it is saved in. If a column length changes, the publisher must follow.
    [Fact]
    public void NotificationModel_TitleAndContentMaxLength_MatchPublisherLimits()
    {
        // Arrange
        var options = new DbContextOptionsBuilder<ApplicationDbContext>()
            .UseNpgsql("Host=localhost;Database=metadata_only;Username=unused;Password=unused")
            .Options;
        using var context = new ApplicationDbContext(options);

        // Act
        var notification = context.Model.FindEntityType(typeof(Notification))!;
        var titleMaxLength = notification.FindProperty(nameof(Notification.Title))!.GetMaxLength();
        var contentMaxLength = notification.FindProperty(nameof(Notification.Content))!.GetMaxLength();

        // Assert
        Assert.Equal(AppNotificationPublisher.MaxTitleLength, titleMaxLength);
        Assert.Equal(AppNotificationPublisher.MaxContentLength, contentMaxLength);
    }
}
