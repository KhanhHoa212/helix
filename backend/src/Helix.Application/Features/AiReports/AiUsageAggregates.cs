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
}

internal sealed class DailyRow
{
    public DateOnly Day { get; set; }
    public int Operations { get; set; }
    public int Failed { get; set; }
    public long Tokens { get; set; }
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

internal sealed class ErrorCountRow
{
    public string ErrorCode { get; set; } = string.Empty;
    public int Count { get; set; }
}

internal sealed class LastUsedRow
{
    public AiFeature Feature { get; set; }
    public DateTimeOffset LastUsedAt { get; set; }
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
            DistinctUsers = g.Where(e => e.UserId != null).Select(e => e.UserId).Distinct().Count()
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
            Tokens = g.Sum(e => (long)(e.InputTokens ?? 0) + (e.OutputTokens ?? 0) + (e.ThinkingTokens ?? 0))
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

    internal static IQueryable<ErrorCountRow> BuildErrorsQuery(IQueryable<AiUsageEvent> window) =>
        window.Where(e => e.Outcome == AiUsageOutcome.Failed)
            .GroupBy(e => e.ErrorCode ?? AiUsageErrorCodes.Failed)
            .Select(g => new ErrorCountRow { ErrorCode = g.Key, Count = g.Count() });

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

    internal static IQueryable<LastUsedRow> BuildLastUsedQuery(IApplicationDbContext context, AiFeature? feature = null)
    {
        var events = context.AiUsageEvents.AsNoTracking();
        if (feature is { } f) events = events.Where(e => e.Feature == f);
        return events.GroupBy(e => e.Feature)
            .Select(g => new LastUsedRow { Feature = g.Key, LastUsedAt = g.Max(e => e.OccurredAt) });
    }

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

    internal static AiFeatureStatus Status(bool configured, AiUsageTotalsDto totals)
    {
        if (!configured) return AiFeatureStatus.NotConfigured;
        if (totals.Operations == 0) return AiFeatureStatus.Idle;
        var judged = totals.Succeeded + totals.Failed;
        return judged >= AttentionMinimumOperations && (double)totals.Failed / judged >= AttentionFailureRate
            ? AiFeatureStatus.Attention
            : AiFeatureStatus.Healthy;
    }

    /// <summary>One point per day of the period, zero where nothing happened.</summary>
    internal static IReadOnlyList<AiUsageDailyPointDto> ToDaily(AiReportPeriod period, IEnumerable<DailyRow> rows)
    {
        var byDay = rows.ToDictionary(r => r.Day);
        var days = period.To.DayNumber - period.From.DayNumber + 1;
        return Enumerable.Range(0, days).Select(i =>
        {
            var date = period.From.AddDays(i);
            return byDay.TryGetValue(date, out var row)
                ? new AiUsageDailyPointDto(date, row.Operations, row.Failed, row.Tokens)
                : new AiUsageDailyPointDto(date, 0, 0, 0);
        }).ToList();
    }
}
