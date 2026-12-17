using FluentValidation;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.AiReports;

public sealed record GetAiFeatureReportQuery(AiFeature Feature, int Days = 30) : IRequest<AiFeatureReportDto>;

public sealed class GetAiFeatureReportQueryValidator : AbstractValidator<GetAiFeatureReportQuery>
{
    public GetAiFeatureReportQueryValidator()
    {
        RuleFor(x => x.Feature).IsInEnum();
        RuleFor(x => x.Days).InclusiveBetween(1, 365);
    }
}

/// <summary>
/// Admin report of one AI feature: totals against the previous period, daily series, a table per model (with p95
/// latency and fallback use) and the failures by code, by model and by day. The status and <c>Recent</c> cover the
/// last 24 hours, not the period. Operations without a user (background jobs) are counted apart.
/// </summary>
public sealed class GetAiFeatureReportQueryHandler(
    IApplicationDbContext context, ICurrentUserService currentUser, IDateTimeService clock, IAiFeatureCatalog catalog)
    : IRequestHandler<GetAiFeatureReportQuery, AiFeatureReportDto>
{
    public async Task<AiFeatureReportDto> Handle(GetAiFeatureReportQuery request, CancellationToken cancellationToken)
    {
        await AiUsageAggregates.RequireAdminAsync(context, currentUser, cancellationToken);

        var feature = request.Feature;
        var configuration = catalog.Get(feature);
        var period = AiReportPeriod.For(clock.UtcNow, request.Days);
        var current = AiUsageAggregates.BuildWindowQuery(context, period.From, period.To, feature);
        var previous = AiUsageAggregates.BuildWindowQuery(context, period.PreviousFrom, period.PreviousTo, feature);

        var currentRows = await AiUsageAggregates.BuildFeatureTotalsQuery(current).ToListAsync(cancellationToken);
        var totals = AiUsageAggregates.ToTotals(currentRows, currentRows.Sum(r => r.DistinctUsers));
        var systemOperations = await current.CountAsync(e => e.UserId == null, cancellationToken);
        var dailyRows = await AiUsageAggregates.BuildDailyQuery(current).ToListAsync(cancellationToken);
        var modelRows = await AiUsageAggregates.BuildByModelQuery(current).ToListAsync(cancellationToken);
        var errorCells = await AiUsageAggregates.BuildErrorCellsQuery(current).ToListAsync(cancellationToken);
        var recent = AiUsageAggregates.ToRecent(await AiUsageAggregates
            .BuildRecentActivityQuery(context, AiUsageAggregates.RecentSince(clock.UtcNow), feature)
            .ToListAsync(cancellationToken));
        // The window row already carries the latest event; only a feature silent in the window needs a probe.
        DateTimeOffset? lastUsedAt = currentRows.FirstOrDefault()?.LastUsedAt;
        lastUsedAt ??= await AiUsageAggregates.BuildLastEventQuery(context, feature).FirstOrDefaultAsync(cancellationToken);
        var metricsSince = await AiUsageAggregates.BuildFirstEventQuery(context, feature).FirstOrDefaultAsync(cancellationToken);

        // No comparison when tracking began (anywhere) after the previous window started, or has not begun at all.
        var firstEventAnywhere = await AiUsageAggregates.BuildFirstEventQuery(context).FirstOrDefaultAsync(cancellationToken);
        AiUsageTotalsDto? previousTotals = null;
        if (AiUsageAggregates.HasPreviousData(firstEventAnywhere, period))
        {
            var previousRows = await AiUsageAggregates.BuildFeatureTotalsQuery(previous).ToListAsync(cancellationToken);
            previousTotals = AiUsageAggregates.ToTotals(previousRows, previousRows.Sum(r => r.DistinctUsers));
        }

        // Nearest-rank p95 per model in SQL (same rank as the assistant report); models per feature are few.
        var byModelRows = new List<AiUsageModelRowDto>(modelRows.Count);
        foreach (var row in modelRows)
        {
            double? p95 = null;
            if (row.Succeeded > 0)
            {
                var rank = (int)Math.Ceiling(0.95 * row.Succeeded);
                // Rows can vanish between the totals and this query (daily purge): then there is simply no p95.
                var latencyMs = await AiUsageAggregates.BuildP95LatencyQuery(current, row.Model, rank).FirstOrDefaultAsync(cancellationToken);
                p95 = latencyMs / 1000.0;
            }

            byModelRows.Add(new AiUsageModelRowDto(
                row.Model,
                row.Operations,
                AiUsageAggregates.SuccessRate(row.Succeeded, row.Failed),
                AiUsageAggregates.AverageSeconds(row.SucceededLatencyMs, row.Succeeded),
                p95,
                row.Requests,
                row.InputTokens,
                row.OutputTokens,
                row.ThinkingTokens,
                row.FallbackOperations));
        }

        var byModel = byModelRows
            .OrderByDescending(r => r.Operations)
            .ThenBy(r => r.Model, StringComparer.Ordinal)
            .ToList();

        return new AiFeatureReportDto(
            feature,
            configuration.Provider,
            configuration.Configured,
            configuration.Models,
            AiUsageAggregates.Status(configuration.Configured, recent),
            request.Days,
            period.From,
            period.To,
            metricsSince,
            lastUsedAt,
            totals,
            previousTotals,
            systemOperations,
            AiUsageAggregates.ToDaily(period, dailyRows),
            byModel,
            AiUsageAggregates.ToErrorRows(errorCells),
            recent,
            AiUsageAggregates.ToErrorModelRows(errorCells),
            AiUsageAggregates.ToErrorDays(errorCells));
    }
}
