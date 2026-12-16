using FluentValidation;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.AiReports;

public sealed record GetAiReportOverviewQuery(int Days = 30) : IRequest<AiReportOverviewDto>;

public sealed class GetAiReportOverviewQueryValidator : AbstractValidator<GetAiReportOverviewQuery>
{
    public GetAiReportOverviewQueryValidator() => RuleFor(x => x.Days).InclusiveBetween(1, 365);
}

/// <summary>
/// Admin overview of every AI feature over the last N Vietnam-local days (today included) and the N days before them.
/// All 17 features are listed, in enum order, even when they have no events. Aggregation happens in SQL.
/// </summary>
public sealed class GetAiReportOverviewQueryHandler(
    IApplicationDbContext context, ICurrentUserService currentUser, IDateTimeService clock, IAiFeatureCatalog catalog)
    : IRequestHandler<GetAiReportOverviewQuery, AiReportOverviewDto>
{
    public async Task<AiReportOverviewDto> Handle(GetAiReportOverviewQuery request, CancellationToken cancellationToken)
    {
        await AiUsageAggregates.RequireAdminAsync(context, currentUser, cancellationToken);

        var period = AiReportPeriod.For(clock.UtcNow, request.Days);
        var current = AiUsageAggregates.BuildWindowQuery(context, period.From, period.To);
        var previous = AiUsageAggregates.BuildWindowQuery(context, period.PreviousFrom, period.PreviousTo);

        var currentRows = await AiUsageAggregates.BuildFeatureTotalsQuery(current).ToListAsync(cancellationToken);
        var currentUsers = await AiUsageAggregates.BuildDistinctUsersQuery(current).CountAsync(cancellationToken);
        var dailyRows = await AiUsageAggregates.BuildDailyQuery(current).ToListAsync(cancellationToken);
        var recentRows = await AiUsageAggregates
            .BuildRecentActivityQuery(context, AiUsageAggregates.RecentSince(clock.UtcNow))
            .ToListAsync(cancellationToken);
        var modelRows = await AiUsageAggregates.BuildModelFeatureQuery(current).ToListAsync(cancellationToken);
        var metricsSince = await AiUsageAggregates.BuildFirstEventQuery(context).FirstOrDefaultAsync(cancellationToken);

        // No comparison when tracking began after the previous window started (or has not begun at all).
        AiUsageTotalsDto? previousTotals = null;
        if (AiUsageAggregates.HasPreviousData(metricsSince, period))
        {
            var previousRows = await AiUsageAggregates.BuildFeatureTotalsQuery(previous).ToListAsync(cancellationToken);
            var previousUsers = await AiUsageAggregates.BuildDistinctUsersQuery(previous).CountAsync(cancellationToken);
            previousTotals = AiUsageAggregates.ToTotals(previousRows, previousUsers);
        }

        var features = new List<AiFeatureSummaryDto>();
        foreach (var configuration in catalog.GetAll())
        {
            var totals = AiUsageAggregates.ToTotals(
                currentRows.Where(r => r.Feature == configuration.Feature).ToList(),
                currentRows.FirstOrDefault(r => r.Feature == configuration.Feature)?.DistinctUsers ?? 0);
            var recent = AiUsageAggregates.ToRecent(recentRows.Where(r => r.Feature == configuration.Feature));
            // The window row already carries the latest event; only a feature silent in the window needs a probe.
            DateTimeOffset? lastUsedAt = currentRows.FirstOrDefault(r => r.Feature == configuration.Feature)?.LastUsedAt;
            lastUsedAt ??= await AiUsageAggregates.BuildLastEventQuery(context, configuration.Feature)
                .FirstOrDefaultAsync(cancellationToken);
            features.Add(new AiFeatureSummaryDto(
                configuration.Feature,
                configuration.Provider,
                configuration.Configured,
                configuration.Models,
                AiUsageAggregates.Status(configuration.Configured, recent),
                totals,
                lastUsedAt,
                recent));
        }

        return new AiReportOverviewDto(
            request.Days,
            period.From,
            period.To,
            metricsSince,
            AiUsageAggregates.ToTotals(currentRows, currentUsers),
            previousTotals,
            AiUsageAggregates.ToDaily(period, dailyRows),
            features,
            AiUsageAggregates.ToOverviewByModel(modelRows));
    }
}
