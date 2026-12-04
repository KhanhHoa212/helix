using Helix.Application.Features.RoleMonitoring;

namespace Helix.Application.Contracts.Persistence;

/// <summary>
/// Optional batching capability implemented by the relational DbContext so role task monitoring can read both
/// current queue counts and daily trend series in a single database round trip.
/// </summary>
public interface IRoleMonitoringBatchReader
{
    Task<(IReadOnlyList<RoleMonitoringCounts> Counts, IReadOnlyList<RoleMonitoringTrendCounts> Trend)>
        ReadRoleMonitoringWithTrendAsync(
            RoleMonitoringScope scope,
            long userId,
            DateTimeOffset now,
            int days,
            CancellationToken cancellationToken = default);
}
