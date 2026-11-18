using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace Helix.Application.Features.HopeSchool.Notifications;

/// <summary>
/// Tells every active Hope School representative when the class placement of a
/// Hope School student changes (transfer, class completed). All representatives share
/// one dataset, so all of them are notified. Best effort: the academic change has already
/// been saved, so a notification failure is logged and never fails the original request.
/// </summary>
public sealed class HopeSchoolPlacementNotifier(
    IApplicationDbContext context,
    IAppNotificationPublisher publisher,
    ILogger<HopeSchoolPlacementNotifier> logger)
{
    /// <param name="studentIds">Students affected by the change; non-Hope students are ignored.</param>
    /// <param name="buildContent">Receives how many of them are Hope School students.</param>
    public async Task NotifyAsync(
        IReadOnlyCollection<long> studentIds,
        string title,
        Func<int, string> buildContent,
        string linkUrl,
        CancellationToken cancellationToken)
    {
        if (studentIds.Count == 0) return;

        try
        {
            var hopeStudentCount = await HopeSchoolStudentScope.StudentIds(context)
                .CountAsync(id => studentIds.Contains(id), cancellationToken);
            if (hopeStudentCount == 0) return;

            var representativeIds = await context.Users.AsNoTracking()
                .Where(u => u.Role == UserRole.HopeSchoolRepresentative && u.Status == UserStatus.Active)
                .Select(u => u.Id)
                .ToListAsync(cancellationToken);
            if (representativeIds.Count == 0) return;

            publisher.EnqueueMany(representativeIds, NotificationType.Enrollment, title, buildContent(hopeStudentCount), linkUrl);
            await context.SaveChangesAsync(cancellationToken);
            await publisher.DispatchQueuedRealtimeAsync(cancellationToken);
        }
        catch (Exception exception) when (exception is not OperationCanceledException)
        {
            logger.LogWarning(exception, "Could not notify Hope School representatives about a placement change: {Title}", title);
        }
    }
}
