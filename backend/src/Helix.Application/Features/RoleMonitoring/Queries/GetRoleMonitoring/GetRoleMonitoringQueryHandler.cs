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

        return new RoleMonitoringDto(
            role, now, RoleMonitoringPolicy.Overall(items.Select(i => i.Status)), workers.JobsEnabled, items);
    }
}
