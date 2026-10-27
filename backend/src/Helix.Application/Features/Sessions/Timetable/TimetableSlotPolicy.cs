using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Sessions.Timetable;

public static class TimetableSlotPolicy
{
    public static async Task RequireAsync(IApplicationDbContext context,
        IEnumerable<(TimeOnly Start, TimeOnly End)> times, CancellationToken token)
    {
        var requested = times.Distinct().ToArray();
        if (requested.Length == 0) return;
        var configuration = await context.TimetableConfigurations.AsNoTracking().SingleOrDefaultAsync(token);
        // Existing deployments continue to operate until a coordinator publishes the first catalog.
        // Once configured, there is no fallback to free-form hours on any scheduling path.
        if (configuration is null) return;
        if (requested.Any(time => !configuration.Slots.Any(slot =>
            slot.StartTime == time.Start && slot.EndTime == time.End)))
            throw new ConflictException("Choose a time slot from the school-wide configuration. Reload the current slots and review the class schedule.");
    }

    public static Task RequireAsync(IApplicationDbContext context, IEnumerable<ClassScheduleSlot>? slots,
        CancellationToken token) => RequireAsync(context,
            (slots ?? []).Select(slot => (slot.StartTime, slot.EndTime)), token);
}
