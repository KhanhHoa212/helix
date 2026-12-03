using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.ClassAssistant.Common;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.ClassAssistant.Queries.GetStats;

/// <summary>
/// Totals only, never any content. They are read from the counters and the "created at" moments kept on each conversation
/// row, which survive deleting a conversation's content or the record it made, so neither changes the numbers.
/// </summary>
public sealed class GetClassAssistantStatsQueryHandler(
    IApplicationDbContext context, ICurrentUserService currentUser, IDateTimeService clock)
    : IRequestHandler<GetClassAssistantStatsQuery, ClassAssistantStatsDto>
{
    public async Task<ClassAssistantStatsDto> Handle(GetClassAssistantStatsQuery request, CancellationToken cancellationToken)
    {
        var actor = await ClassAssistantAccess.RequireActorAsync(context, currentUser, cancellationToken);
        if (actor.Role != UserRole.Admin) throw new ForbiddenAccessException();

        var since = new DateTimeOffset(clock.UtcNow).AddDays(-request.Days);
        var totals = await Totals(context.AssistantConversations.AsNoTracking(), since).FirstOrDefaultAsync(cancellationToken);

        return ToDto(request.Days, totals);
    }

    /// <summary>Turns one row of sums into the public numbers. Shared with the Admin report, so both always agree.</summary>
    internal static ClassAssistantStatsDto ToDto(int days, StatsTotals? totals)
    {
        if (totals is null)
            return new ClassAssistantStatsDto(days, 0, 0, 0, null, 0, 0, 0, 0, 0, null);

        // Only turns that worked count toward the average: a 20 second timeout must not skew it.
        var successfulTurns = totals.Assistant - totals.Errors;
        return new ClassAssistantStatsDto(
            days,
            totals.Conversations,
            totals.Classes,
            totals.Conversations == 0 ? 0 : (double)totals.CreatedAnything / totals.Conversations,
            successfulTurns > 0 ? (double)totals.Latency / successfulTurns / 1000 : null,
            totals.Errors,
            totals.InputTokens,
            totals.OutputTokens,
            totals.Up,
            totals.Down,
            totals.Up + totals.Down > 0 ? (double)totals.Up / (totals.Up + totals.Down) : null,
            totals.Programs,
            totals.Courses);
    }

    /// <summary>One row of sums over every conversation created since the cutoff. Empty when there is none.</summary>
    internal sealed record StatsTotals(int Conversations, int Classes, long Latency, int Assistant, int Errors,
        long InputTokens, long OutputTokens, int Up, int Down, int Programs, int Courses, int CreatedAnything);

    /// <summary>
    /// A single grouped aggregate over conversations created in [since, until), or from since onward when until is null. Deleted and purged conversations are included on purpose: the counters outlive their content.
    /// Kept as an IQueryable so a test can read the SQL the real provider generates.
    /// </summary>
    internal static IQueryable<StatsTotals> Totals(IQueryable<Helix.Domain.Entities.AssistantConversation> source, DateTimeOffset since, DateTimeOffset? until = null) =>
        source.Where(c => c.CreatedAt >= since && (until == null || c.CreatedAt < until))
            .GroupBy(_ => 1)
            .Select(g => new StatsTotals(
                g.Count(),
                g.Count(c => c.ClassCreatedAt != null),
                g.Sum(c => c.LatencyMsTotal),
                g.Sum(c => c.AssistantMessageCount),
                g.Sum(c => c.AiErrorCount),
                g.Sum(c => c.InputTokensTotal),
                g.Sum(c => c.OutputTokensTotal),
                g.Sum(c => c.ThumbsUpCount),
                g.Sum(c => c.ThumbsDownCount),
                g.Count(c => c.ProgramCreatedAt != null),
                g.Count(c => c.CourseCreatedAt != null),
                g.Count(c => c.ProgramCreatedAt != null || c.CourseCreatedAt != null || c.ClassCreatedAt != null)));
}
