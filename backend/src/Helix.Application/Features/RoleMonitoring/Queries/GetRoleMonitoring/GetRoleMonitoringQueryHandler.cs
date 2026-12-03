using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Domain.Enums;
using MediatR;

namespace Helix.Application.Features.RoleMonitoring.Queries.GetRoleMonitoring;

public sealed class GetRoleMonitoringQueryHandler(
    IApplicationDbContext db,
    ICurrentUserService currentUser,
    IBackgroundWorkState workers,
    IDateTimeService clock) : IRequestHandler<GetRoleMonitoringQuery, RoleMonitoringDto>
{
    public async Task<RoleMonitoringDto> Handle(GetRoleMonitoringQuery request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(db, currentUser, cancellationToken);
        var (scope, role) = actor.Role switch
        {
            UserRole.Coordinator => (RoleMonitoringScope.Coordinator, "coordinator"),
            UserRole.Mentor => (RoleMonitoringScope.Mentor, "mentor"),
            UserRole.Student => (RoleMonitoringScope.Student, "student"),
            UserRole.HopeSchoolRepresentative => (RoleMonitoringScope.HopeSchool, "hopeSchool"),
            // Administrators have the system monitoring page, which already covers every queue.
            _ => throw new ForbiddenAccessException("Task monitoring is for coordinators, mentors, students and Hope School."),
        };

        var now = new DateTimeOffset(DateTime.SpecifyKind(clock.UtcNow, DateTimeKind.Utc));
        var counts = (await db.ReadRoleMonitoringAsync(scope, actor.Id, now, cancellationToken))
            .ToDictionary(c => c.Key, StringComparer.Ordinal);

        // The order and the set of rows come from the policy, so a missing row reads as zero instead of vanishing.
        var items = RoleMonitoringPolicy.Keys(scope)
            .Select(key => RoleMonitoringPolicy.Item(
                scope,
                counts.GetValueOrDefault(key) ?? new RoleMonitoringCounts(key, 0, 0, 0, 0, 0, null),
                now,
                workers.JobsEnabled,
                workers.CalendarConfigured))
            .ToList();

        var trend = await ReadTrendAsync(scope, actor.Id, now, cancellationToken);

        return new RoleMonitoringDto(
            role, now, RoleMonitoringPolicy.Overall(items.Select(i => i.Status)), workers.JobsEnabled, items, trend);
    }

    /// <summary>Every flow of the role with every day of the window, so the chart never has holes.</summary>
    private async Task<IReadOnlyList<RoleMonitoringFlowDto>> ReadTrendAsync(
        RoleMonitoringScope scope, long userId, DateTimeOffset now, CancellationToken cancellationToken)
    {
        var flows = RoleMonitoringPolicy.Flows(scope);
        if (flows.Count == 0) return [];

        var rows = await db.ReadRoleMonitoringTrendAsync(
            scope, userId, now, RoleMonitoringPolicy.TrendDays, cancellationToken);
        var byDay = rows.ToDictionary(r => (r.Flow, r.Day));
        var today = DateOnly.FromDateTime(now.UtcDateTime.AddHours(7));
        var days = Enumerable.Range(0, RoleMonitoringPolicy.TrendDays)
            .Select(offset => today.AddDays(offset - RoleMonitoringPolicy.TrendDays + 1))
            .ToList();

        return flows
            .Select(flow => new RoleMonitoringFlowDto(
                flow,
                days.Select(day => byDay.TryGetValue((flow, day), out var row)
                        ? new RoleMonitoringDayDto(day, row.First, row.Second)
                        : new RoleMonitoringDayDto(day, 0, 0))
                    .ToList()))
            .ToList();
    }
}
