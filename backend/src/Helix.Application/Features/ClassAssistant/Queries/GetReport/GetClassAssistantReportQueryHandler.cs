using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.ClassAssistant.Common;
using Helix.Application.Features.ClassAssistant.Queries.GetStats;
using Helix.Application.Features.Classes.Common;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.ClassAssistant.Queries.GetReport;

/// <summary>
/// Admin report over the last N Vietnam-local days (today included) and the N days before them. Totals come from the
/// same aggregate as the dashboard card; the per-turn tables come from <c>assistant_turn_metrics</c>, which keeps no content
/// and survives deleting a chat. Turn-level data only exists from the day that table was introduced (see MetricsSince).
/// Daily points count each event on the day it happened: a conversation on the day it started, a record on the day it
/// was created, a turn on the day it was answered.
/// </summary>
public sealed class GetClassAssistantReportQueryHandler(
    IApplicationDbContext context, ICurrentUserService currentUser, IDateTimeService clock)
    : IRequestHandler<GetClassAssistantReportQuery, ClassAssistantReportDto>
{
    private static readonly TimeSpan VietnamOffset = TimeSpan.FromHours(7);

    public async Task<ClassAssistantReportDto> Handle(GetClassAssistantReportQuery request, CancellationToken cancellationToken)
    {
        var actor = await ClassAssistantAccess.RequireActorAsync(context, currentUser, cancellationToken);
        if (actor.Role != UserRole.Admin) throw new ForbiddenAccessException();

        var days = request.Days;
        var today = AcademicDeliveryPolicy.LocalTime(clock.UtcNow).Date;
        var firstDay = today.AddDays(-(days - 1));
        var start = StartOfLocalDay(firstDay);
        var previousStart = StartOfLocalDay(firstDay.AddDays(-days));

        var conversations = context.AssistantConversations.AsNoTracking();
        // Aggregate current and previous periods in a single database round trip.
        var periodRows = await conversations
            .Where(c => c.CreatedAt >= previousStart)
            .GroupBy(c => c.CreatedAt >= start)
            .Select(g => new
            {
                IsCurrent = g.Key,
                Conversations = g.Count(),
                Classes = g.Count(c => c.ClassCreatedAt != null),
                Latency = g.Sum(c => c.LatencyMsTotal),
                Assistant = g.Sum(c => c.AssistantMessageCount),
                Errors = g.Sum(c => c.AiErrorCount),
                InputTokens = g.Sum(c => c.InputTokensTotal),
                OutputTokens = g.Sum(c => c.OutputTokensTotal),
                Up = g.Sum(c => c.ThumbsUpCount),
                Down = g.Sum(c => c.ThumbsDownCount),
                Programs = g.Count(c => c.ProgramCreatedAt != null),
                Courses = g.Count(c => c.CourseCreatedAt != null),
                CreatedAnything = g.Count(c => c.ProgramCreatedAt != null || c.CourseCreatedAt != null || c.ClassCreatedAt != null),
            })
            .ToListAsync(cancellationToken);
        var currentRow = periodRows.FirstOrDefault(r => r.IsCurrent);
        var previousRow = periodRows.FirstOrDefault(r => !r.IsCurrent);
        var summary = GetClassAssistantStatsQueryHandler.ToDto(days, currentRow is null
            ? null
            : new GetClassAssistantStatsQueryHandler.StatsTotals(currentRow.Conversations, currentRow.Classes,
                currentRow.Latency, currentRow.Assistant, currentRow.Errors, currentRow.InputTokens,
                currentRow.OutputTokens, currentRow.Up, currentRow.Down, currentRow.Programs,
                currentRow.Courses, currentRow.CreatedAnything));
        var previous = GetClassAssistantStatsQueryHandler.ToDto(days, previousRow is null
            ? null
            : new GetClassAssistantStatsQueryHandler.StatsTotals(previousRow.Conversations, previousRow.Classes,
                previousRow.Latency, previousRow.Assistant, previousRow.Errors, previousRow.InputTokens,
                previousRow.OutputTokens, previousRow.Up, previousRow.Down, previousRow.Programs,
                previousRow.Courses, previousRow.CreatedAnything));

        var metrics = await context.AssistantTurnMetrics.AsNoTracking()
            .Where(m => m.OccurredAt >= start)
            .Select(m => new TurnRow(m.OccurredAt, m.Path, m.Model, m.PromptVersion, m.Succeeded, m.ErrorCode,
                m.InputTokens, m.OutputTokens, m.LatencyMs, m.ToolHops, m.UsedFallbackModel))
            .ToListAsync(cancellationToken);

        var events = await conversations
            .Where(c => c.CreatedAt >= start || c.ProgramCreatedAt >= start || c.CourseCreatedAt >= start || c.ClassCreatedAt >= start)
            .Select(c => new ConversationEvents(c.CreatedAt, c.ProgramCreatedAt, c.CourseCreatedAt, c.ClassCreatedAt))
            .ToListAsync(cancellationToken);

        var metricsSince = await context.AssistantTurnMetrics.AsNoTracking()
            .Select(m => (DateTimeOffset?)m.OccurredAt)
            .OrderBy(value => value)
            .FirstOrDefaultAsync(cancellationToken);

        return new ClassAssistantReportDto(
            days,
            start,
            summary,
            previous,
            BuildDaily(firstDay, days, events, metrics),
            BuildByModel(metrics),
            BuildErrors(metrics),
            new ClassAssistantFeedbackDto(summary.ThumbsUp, summary.ThumbsDown, summary.PositiveRate),
            metricsSince);
    }

    private sealed record TurnRow(DateTimeOffset OccurredAt, AssistantTurnPath Path, string? Model, string? PromptVersion,
        bool Succeeded, string? ErrorCode, int? InputTokens, int? OutputTokens, int LatencyMs, short? ToolHops, bool UsedFallbackModel);

    private sealed record ConversationEvents(
        DateTimeOffset CreatedAt, DateTimeOffset? ProgramCreatedAt, DateTimeOffset? CourseCreatedAt, DateTimeOffset? ClassCreatedAt);

    /// <summary>
    /// The UTC moment a Vietnam-local day begins. Npgsql only writes a DateTimeOffset with offset 0 to
    /// timestamp with time zone, so the +07:00 value is converted before it reaches a query.
    /// </summary>
    internal static DateTimeOffset StartOfLocalDay(DateOnly localDay) =>
        new DateTimeOffset(localDay.ToDateTime(TimeOnly.MinValue), VietnamOffset).ToUniversalTime();

    private static DateOnly LocalDay(DateTimeOffset moment) => AcademicDeliveryPolicy.LocalTime(moment.UtcDateTime).Date;

    private static IReadOnlyList<ClassAssistantDailyPointDto> BuildDaily(
        DateOnly firstDay, int days, List<ConversationEvents> events, List<TurnRow> metrics)
    {
        var started = new int[days];
        var programs = new int[days];
        var courses = new int[days];
        var classes = new int[days];
        var turns = new int[days];
        var failed = new int[days];

        void Count(int[] bucket, DateTimeOffset? moment)
        {
            if (moment is null) return;
            var index = LocalDay(moment.Value).DayNumber - firstDay.DayNumber;
            if (index >= 0 && index < days) bucket[index]++;
        }

        foreach (var item in events)
        {
            Count(started, item.CreatedAt);
            Count(programs, item.ProgramCreatedAt);
            Count(courses, item.CourseCreatedAt);
            Count(classes, item.ClassCreatedAt);
        }

        foreach (var metric in metrics)
        {
            Count(turns, metric.OccurredAt);
            if (!metric.Succeeded) Count(failed, metric.OccurredAt);
        }

        return Enumerable.Range(0, days)
            .Select(i => new ClassAssistantDailyPointDto(
                firstDay.AddDays(i), started[i], programs[i], courses[i], classes[i], turns[i], failed[i]))
            .ToList();
    }

    private static IReadOnlyList<ClassAssistantModelRowDto> BuildByModel(List<TurnRow> metrics) =>
        metrics.GroupBy(m => (m.Path, m.Model, m.PromptVersion))
            .Select(g =>
            {
                var rows = g.ToList();
                var succeeded = rows.Where(r => r.Succeeded).ToList();
                var latencies = succeeded.Select(r => r.LatencyMs).Order().ToList();
                var hops = rows.Where(r => r.ToolHops is not null).Select(r => (double)r.ToolHops!.Value).ToList();
                return new ClassAssistantModelRowDto(
                    g.Key.Path,
                    g.Key.Model,
                    g.Key.PromptVersion,
                    rows.Count,
                    succeeded.Count,
                    (double)succeeded.Count / rows.Count,
                    latencies.Count > 0 ? latencies.Average() / 1000 : null,
                    latencies.Count > 0 ? Percentile95(latencies) / 1000.0 : null,
                    rows.Sum(r => (long)(r.InputTokens ?? 0)),
                    rows.Sum(r => (long)(r.OutputTokens ?? 0)),
                    hops.Count > 0 ? hops.Average() : null,
                    rows.Count(r => r.UsedFallbackModel));
            })
            .OrderByDescending(r => r.Turns)
            .ThenBy(r => r.Path)
            .ThenBy(r => r.Model, StringComparer.Ordinal)
            .ThenBy(r => r.PromptVersion, StringComparer.Ordinal)
            .ToList();

    /// <summary>Nearest-rank 95th percentile of an ascending list.</summary>
    internal static int Percentile95(IReadOnlyList<int> ascending) =>
        ascending[Math.Max(0, (int)Math.Ceiling(0.95 * ascending.Count) - 1)];

    private static IReadOnlyList<ClassAssistantErrorRowDto> BuildErrors(List<TurnRow> metrics) =>
        metrics.Where(m => !m.Succeeded)
            .GroupBy(m => m.ErrorCode ?? AssistantErrorCodes.Failed)
            .Select(g => new ClassAssistantErrorRowDto(g.Key, g.Count()))
            .OrderByDescending(r => r.Count)
            .ThenBy(r => r.ErrorCode, StringComparer.Ordinal)
            .ToList();
}
