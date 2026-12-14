using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Classes.Common;
using Helix.Domain.Common;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.AiReports;

/// <summary>Counters of one feature in one window, as the database returns them.</summary>
internal sealed class FeatureTotalsRow
{
    public AiFeature Feature { get; set; }
    public int Operations { get; set; }
    public int Succeeded { get; set; }
    public int Failed { get; set; }
    public int Canceled { get; set; }
    public long Requests { get; set; }
    public long InputTokens { get; set; }
    public long OutputTokens { get; set; }
    public long ThinkingTokens { get; set; }
    public long SucceededLatencyMs { get; set; }
    public int DistinctUsers { get; set; }
    public DateTimeOffset LastUsedAt { get; set; }
}

internal sealed class DailyRow
{
    public DateOnly Day { get; set; }
    public int Operations { get; set; }
    public int Failed { get; set; }
    public long InputTokens { get; set; }
    public long OutputTokens { get; set; }
    public long ThinkingTokens { get; set; }
}

internal sealed class ModelTotalsRow
{
    public string? Model { get; set; }
    public int Operations { get; set; }
    public int Succeeded { get; set; }
    public int Failed { get; set; }
    public long Requests { get; set; }
    public long InputTokens { get; set; }
    public long OutputTokens { get; set; }
    public long ThinkingTokens { get; set; }
    public long SucceededLatencyMs { get; set; }
    public int FallbackOperations { get; set; }
}

/// <summary>Counters of one (model, feature) pair in one window.</summary>
internal sealed class ModelFeatureRow
{
    public string? Model { get; set; }
    public AiFeature Feature { get; set; }
    public int Operations { get; set; }
    public int Succeeded { get; set; }
    public int Failed { get; set; }
    public long Requests { get; set; }
    public long InputTokens { get; set; }
    public long OutputTokens { get; set; }
    public long ThinkingTokens { get; set; }
    public long SucceededLatencyMs { get; set; }
    public int FallbackOperations { get; set; }
}

/// <summary>Failures of one (day, code, model) cell.</summary>
internal sealed class ErrorCellRow
{
    public DateOnly Day { get; set; }
    public string ErrorCode { get; set; } = string.Empty;
    public string? Model { get; set; }
    public int Count { get; set; }
    public DateTimeOffset LastOccurredAt { get; set; }
}

/// <summary>Events of the last 24 hours grouped by (feature, outcome, raw error code).</summary>
internal sealed class RecentActivityRow
{
    public AiFeature Feature { get; set; }
    public AiUsageOutcome Outcome { get; set; }
    public string? ErrorCode { get; set; }
    public int Count { get; set; }
    public DateTimeOffset LastOccurredAt { get; set; }
}

internal sealed class UserUsageRow
{
    public long UserId { get; set; }
    public int Operations { get; set; }
    public int Failed { get; set; }
    public long Tokens { get; set; }
    public DateTimeOffset LastUsedAt { get; set; }
}

/// <summary>
/// The queries and the arithmetic shared by the three AI report handlers. Every query aggregates in SQL; only the
/// per-model p95 loads rows (the latencies of one feature in one window). The <c>Build...</c> methods return unexecuted
/// queries so one test can render each of them to SQL.
/// </summary>
internal static class AiUsageAggregates
{
    internal const double AttentionFailureRate = 0.10;
    internal const int AttentionMinimumOperations = 5;
    internal const int AttentionFailuresWithoutSuccess = 2;
    internal static readonly TimeSpan RecentWindow = TimeSpan.FromHours(24);

    internal static DateTimeOffset RecentSince(DateTime utcNow) =>
        new DateTimeOffset(utcNow, TimeSpan.Zero) - RecentWindow;

    private sealed class OrdinalNullLast : IComparer<string?>
    {
        public static readonly OrdinalNullLast Instance = new();

        public int Compare(string? x, string? y) =>
            x is null ? (y is null ? 0 : 1) : y is null ? -1 : string.CompareOrdinal(x, y);
    }

    internal static async Task RequireAdminAsync(
        IApplicationDbContext context, ICurrentUserService currentUser, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(context, currentUser, cancellationToken);
        if (actor.Role != UserRole.Admin) throw new ForbiddenAccessException();
    }

    /// <summary>Events whose Vietnam-local day lies in the inclusive range, optionally of one feature.</summary>
    internal static IQueryable<AiUsageEvent> BuildWindowQuery(
        IApplicationDbContext context, DateOnly from, DateOnly to, AiFeature? feature = null)
    {
        var events = context.AiUsageEvents.AsNoTracking().Where(e => e.LocalDay >= from && e.LocalDay <= to);
        return feature is { } f ? events.Where(e => e.Feature == f) : events;
    }

    internal static IQueryable<FeatureTotalsRow> BuildFeatureTotalsQuery(IQueryable<AiUsageEvent> window) =>
        window.GroupBy(e => e.Feature).Select(g => new FeatureTotalsRow
        {
            Feature = g.Key,
            Operations = g.Count(),
            Succeeded = g.Count(e => e.Outcome == AiUsageOutcome.Succeeded),
            Failed = g.Count(e => e.Outcome == AiUsageOutcome.Failed),
            Canceled = g.Count(e => e.Outcome == AiUsageOutcome.Canceled),
            Requests = g.Sum(e => (long)e.Requests),
            InputTokens = g.Sum(e => (long)(e.InputTokens ?? 0)),
            OutputTokens = g.Sum(e => (long)(e.OutputTokens ?? 0)),
            ThinkingTokens = g.Sum(e => (long)(e.ThinkingTokens ?? 0)),
            SucceededLatencyMs = g.Sum(e => e.Outcome == AiUsageOutcome.Succeeded ? (long)e.LatencyMs : 0L),
            DistinctUsers = g.Where(e => e.UserId != null).Select(e => e.UserId).Distinct().Count(),
            LastUsedAt = g.Max(e => e.OccurredAt)
        });

    /// <summary>People who used any feature in the window (the sum of the per-feature counts would count them twice).</summary>
    internal static IQueryable<long?> BuildDistinctUsersQuery(IQueryable<AiUsageEvent> window) =>
        window.Where(e => e.UserId != null).Select(e => e.UserId).Distinct();

    internal static IQueryable<DailyRow> BuildDailyQuery(IQueryable<AiUsageEvent> window) =>
        window.GroupBy(e => e.LocalDay).Select(g => new DailyRow
        {
            Day = g.Key,
            Operations = g.Count(),
            Failed = g.Count(e => e.Outcome == AiUsageOutcome.Failed),
            InputTokens = g.Sum(e => (long)(e.InputTokens ?? 0)),
            OutputTokens = g.Sum(e => (long)(e.OutputTokens ?? 0)),
            ThinkingTokens = g.Sum(e => (long)(e.ThinkingTokens ?? 0))
        });

    internal static IQueryable<ModelTotalsRow> BuildByModelQuery(IQueryable<AiUsageEvent> window) =>
        window.GroupBy(e => e.Model).Select(g => new ModelTotalsRow
        {
            Model = g.Key,
            Operations = g.Count(),
            Succeeded = g.Count(e => e.Outcome == AiUsageOutcome.Succeeded),
            Failed = g.Count(e => e.Outcome == AiUsageOutcome.Failed),
            Requests = g.Sum(e => (long)e.Requests),
            InputTokens = g.Sum(e => (long)(e.InputTokens ?? 0)),
            OutputTokens = g.Sum(e => (long)(e.OutputTokens ?? 0)),
            ThinkingTokens = g.Sum(e => (long)(e.ThinkingTokens ?? 0)),
            SucceededLatencyMs = g.Sum(e => e.Outcome == AiUsageOutcome.Succeeded ? (long)e.LatencyMs : 0L),
            FallbackOperations = g.Count(e => e.UsedFallbackModel)
        });

    internal static IQueryable<ModelFeatureRow> BuildModelFeatureQuery(IQueryable<AiUsageEvent> window) =>
        window.GroupBy(e => new { e.Model, e.Feature }).Select(g => new ModelFeatureRow
        {
            Model = g.Key.Model,
            Feature = g.Key.Feature,
            Operations = g.Count(),
            Succeeded = g.Count(e => e.Outcome == AiUsageOutcome.Succeeded),
            Failed = g.Count(e => e.Outcome == AiUsageOutcome.Failed),
            Requests = g.Sum(e => (long)e.Requests),
            InputTokens = g.Sum(e => (long)(e.InputTokens ?? 0)),
            OutputTokens = g.Sum(e => (long)(e.OutputTokens ?? 0)),
            ThinkingTokens = g.Sum(e => (long)(e.ThinkingTokens ?? 0)),
            SucceededLatencyMs = g.Sum(e => e.Outcome == AiUsageOutcome.Succeeded ? (long)e.LatencyMs : 0L),
            FallbackOperations = g.Count(e => e.UsedFallbackModel)
        });

    internal static IQueryable<ErrorCellRow> BuildErrorCellsQuery(IQueryable<AiUsageEvent> window) =>
        window.Where(e => e.Outcome == AiUsageOutcome.Failed)
            .GroupBy(e => new { e.LocalDay, ErrorCode = e.ErrorCode ?? AiUsageErrorCodes.Failed, e.Model })
            .Select(g => new ErrorCellRow
            {
                Day = g.Key.LocalDay,
                ErrorCode = g.Key.ErrorCode,
                Model = g.Key.Model,
                Count = g.Count(),
                LastOccurredAt = g.Max(e => e.OccurredAt)
            });

    internal static IQueryable<RecentActivityRow> BuildRecentActivityQuery(
        IApplicationDbContext context, DateTimeOffset since, AiFeature? feature = null)
    {
        var events = context.AiUsageEvents.AsNoTracking().Where(e => e.OccurredAt >= since);
        if (feature is { } f) events = events.Where(e => e.Feature == f);
        return events.GroupBy(e => new { e.Feature, e.Outcome, e.ErrorCode }).Select(g => new RecentActivityRow
        {
            Feature = g.Key.Feature,
            Outcome = g.Key.Outcome,
            ErrorCode = g.Key.ErrorCode,
            Count = g.Count(),
            LastOccurredAt = g.Max(e => e.OccurredAt)
        });
    }

    /// <summary>
    /// The nearest-rank 95th percentile latency of one model's succeeded operations, computed by the database: the
    /// <paramref name="rank"/>-th smallest value (1-based, <c>ceil(0.95 * succeeded)</c>). A null model matches null.
    /// </summary>
    internal static IQueryable<int?> BuildP95LatencyQuery(IQueryable<AiUsageEvent> window, string? model, int rank) =>
        window.Where(e => e.Outcome == AiUsageOutcome.Succeeded && e.Model == model)
            .OrderBy(e => e.LatencyMs)
            .Skip(Math.Max(rank, 1) - 1)
            .Select(e => (int?)e.LatencyMs);

    /// <summary>
    /// A previous-period comparison is only honest when tracking already existed at the start of that window; otherwise
    /// the report shows no comparison instead of a delta against missing data.
    /// </summary>
    internal static bool HasPreviousData(DateTimeOffset? firstEventAt, AiReportPeriod period) =>
        firstEventAt is { } first && AcademicDeliveryPolicy.LocalTime(first.UtcDateTime).Date <= period.PreviousFrom;

    internal static IQueryable<DateTimeOffset?> BuildLastEventQuery(IApplicationDbContext context, AiFeature feature) =>
        context.AiUsageEvents.AsNoTracking().Where(e => e.Feature == feature)
            .OrderByDescending(e => e.OccurredAt).Select(e => (DateTimeOffset?)e.OccurredAt);

    internal static IQueryable<DateTimeOffset?> BuildFirstEventQuery(IApplicationDbContext context, AiFeature? feature = null)
    {
        var events = context.AiUsageEvents.AsNoTracking();
        if (feature is { } f) events = events.Where(e => e.Feature == f);
        return events.OrderBy(e => e.OccurredAt).Select(e => (DateTimeOffset?)e.OccurredAt);
    }

    internal static IQueryable<UserUsageRow> BuildUserUsageQuery(IQueryable<AiUsageEvent> window) =>
        window.Where(e => e.UserId != null)
            .GroupBy(e => e.UserId!.Value)
            .Select(g => new UserUsageRow
            {
                UserId = g.Key,
                Operations = g.Count(),
                Failed = g.Count(e => e.Outcome == AiUsageOutcome.Failed),
                Tokens = g.Sum(e => (long)(e.InputTokens ?? 0) + (e.OutputTokens ?? 0) + (e.ThinkingTokens ?? 0)),
                LastUsedAt = g.Max(e => e.OccurredAt)
            });

    internal static IQueryable<UserUsageRow> BuildUserPageQuery(
        IQueryable<UserUsageRow> perUser, int pageNumber, int pageSize) =>
        perUser.OrderByDescending(u => u.Operations).ThenBy(u => u.UserId)
            .Skip((pageNumber - 1) * pageSize).Take(pageSize);

    internal static AiUsageTotalsDto ToTotals(IReadOnlyCollection<FeatureTotalsRow> rows, int distinctUsers)
    {
        var succeeded = rows.Sum(r => r.Succeeded);
        var failed = rows.Sum(r => r.Failed);
        var latencyMs = rows.Sum(r => r.SucceededLatencyMs);
        return new AiUsageTotalsDto(
            rows.Sum(r => r.Operations),
            succeeded,
            failed,
            rows.Sum(r => r.Canceled),
            SuccessRate(succeeded, failed),
            rows.Sum(r => r.Requests),
            rows.Sum(r => r.InputTokens),
            rows.Sum(r => r.OutputTokens),
            rows.Sum(r => r.ThinkingTokens),
            AverageSeconds(latencyMs, succeeded),
            distinctUsers);
    }

    /// <summary>Succeeded over succeeded plus failed; canceled operations are the caller leaving and do not count.</summary>
    internal static double? SuccessRate(int succeeded, int failed) =>
        succeeded + failed == 0 ? null : (double)succeeded / (succeeded + failed);

    internal static double? AverageSeconds(long succeededLatencyMs, int succeeded) =>
        succeeded == 0 ? null : succeededLatencyMs / (double)succeeded / 1000;

    /// <summary>Status from the last 24 hours only (the period totals do not influence it).</summary>
    internal static AiFeatureStatus Status(bool configured, AiRecentActivityDto recent)
    {
        if (!configured) return AiFeatureStatus.NotConfigured;
        if (recent.Operations == 0) return AiFeatureStatus.Idle;
        var judged = recent.Succeeded + recent.Failed;
        var rateBreached = judged >= AttentionMinimumOperations && (double)recent.Failed / judged >= AttentionFailureRate;
        var failingWithoutSuccess = recent.Failed >= AttentionFailuresWithoutSuccess && recent.Succeeded == 0;
        return rateBreached || failingWithoutSuccess ? AiFeatureStatus.Attention : AiFeatureStatus.Healthy;
    }

    /// <summary>Rolls the rows of one feature up; a failure without a code counts as AI_FAILED.</summary>
    internal static AiRecentActivityDto ToRecent(IEnumerable<RecentActivityRow> rows)
    {
        var list = rows.ToList();
        var failed = list.Where(r => r.Outcome == AiUsageOutcome.Failed).ToList();
        var top = failed
            .GroupBy(r => r.ErrorCode ?? AiUsageErrorCodes.Failed)
            .Select(g => (Code: g.Key, Count: g.Sum(r => r.Count)))
            .OrderByDescending(x => x.Count)
            .ThenBy(x => x.Code, StringComparer.Ordinal)
            .Select(x => x.Code)
            .FirstOrDefault();
        return new AiRecentActivityDto(
            list.Sum(r => r.Count),
            list.Where(r => r.Outcome == AiUsageOutcome.Succeeded).Sum(r => r.Count),
            failed.Sum(r => r.Count),
            list.Where(r => r.Outcome == AiUsageOutcome.Canceled).Sum(r => r.Count),
            failed.Count == 0 ? null : failed.Max(r => r.LastOccurredAt),
            top);
    }

    internal static IReadOnlyList<AiOverviewModelRowDto> ToOverviewByModel(IEnumerable<ModelFeatureRow> rows) =>
        rows.GroupBy(r => r.Model)
            .Select(g =>
            {
                var succeeded = g.Sum(r => r.Succeeded);
                return new AiOverviewModelRowDto(
                    g.Key,
                    g.Select(r => r.Feature).Distinct().Order().ToList(),
                    g.Sum(r => r.Operations),
                    SuccessRate(succeeded, g.Sum(r => r.Failed)),
                    AverageSeconds(g.Sum(r => r.SucceededLatencyMs), succeeded),
                    g.Sum(r => r.Requests),
                    g.Sum(r => r.InputTokens),
                    g.Sum(r => r.OutputTokens),
                    g.Sum(r => r.ThinkingTokens),
                    g.Sum(r => r.FallbackOperations));
            })
            .OrderByDescending(r => r.Operations)
            .ThenBy(r => r.Model, OrdinalNullLast.Instance)
            .ToList();

    internal static IReadOnlyList<AiUsageErrorRowDto> ToErrorRows(IEnumerable<ErrorCellRow> cells) =>
        cells.GroupBy(c => c.ErrorCode)
            .Select(g => new AiUsageErrorRowDto(
                g.Key,
                g.Sum(c => c.Count),
                g.Max(c => c.LastOccurredAt),
                g.GroupBy(c => c.Model)
                    .Select(m => (Model: m.Key, Count: m.Sum(c => c.Count)))
                    .OrderByDescending(m => m.Count)
                    .ThenBy(m => m.Model, OrdinalNullLast.Instance)
                    .First().Model))
            .OrderByDescending(r => r.Count)
            .ThenBy(r => r.ErrorCode, StringComparer.Ordinal)
            .ToList();

    internal static IReadOnlyList<AiUsageErrorModelRowDto> ToErrorModelRows(IEnumerable<ErrorCellRow> cells) =>
        cells.GroupBy(c => c.Model)
            .Select(g => new AiUsageErrorModelRowDto(g.Key, g.Sum(c => c.Count)))
            .OrderByDescending(r => r.Count)
            .ThenBy(r => r.Model, OrdinalNullLast.Instance)
            .ToList();

    internal static IReadOnlyList<AiUsageErrorDayDto> ToErrorDays(IEnumerable<ErrorCellRow> cells) =>
        cells.GroupBy(c => c.Day)
            .OrderBy(g => g.Key)
            .Select(g => new AiUsageErrorDayDto(g.Key, ToErrorRows(g), ToErrorModelRows(g)))
            .ToList();

    /// <summary>One point per day of the period, zero where nothing happened.</summary>
    internal static IReadOnlyList<AiUsageDailyPointDto> ToDaily(AiReportPeriod period, IEnumerable<DailyRow> rows)
    {
        var byDay = rows.ToDictionary(r => r.Day);
        var days = period.To.DayNumber - period.From.DayNumber + 1;
        return Enumerable.Range(0, days).Select(i =>
        {
            var date = period.From.AddDays(i);
            return byDay.TryGetValue(date, out var row)
                ? new AiUsageDailyPointDto(
                    date, row.Operations, row.Failed,
                    row.InputTokens + row.OutputTokens + row.ThinkingTokens,
                    row.InputTokens, row.OutputTokens, row.ThinkingTokens)
                : new AiUsageDailyPointDto(date, 0, 0, 0, 0, 0, 0);
        }).ToList();
    }
}
