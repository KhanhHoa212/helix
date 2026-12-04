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
        var lastUsed = (await AiUsageAggregates.BuildLastUsedQuery(context).ToListAsync(cancellationToken))
            .ToDictionary(r => r.Feature, r => r.LastUsedAt);
        var metricsSince = await AiUsageAggregates.BuildFirstEventQuery(context).FirstOrDefaultAsync(cancellationToken);

        // No comparison when tracking began after the previous window started (or has not begun at all).
        AiUsageTotalsDto? previousTotals = null;
        if (AiUsageAggregates.HasPreviousData(metricsSince, period))
        {
            var previousRows = await AiUsageAggregates.BuildFeatureTotalsQuery(previous).ToListAsync(cancellationToken);
            var previousUsers = await AiUsageAggregates.BuildDistinctUsersQuery(previous).CountAsync(cancellationToken);
            previousTotals = AiUsageAggregates.ToTotals(previousRows, previousUsers);
        }

        var features = catalog.GetAll().Select(configuration =>
        {
            var totals = AiUsageAggregates.ToTotals(
                currentRows.Where(r => r.Feature == configuration.Feature).ToList(),
                currentRows.FirstOrDefault(r => r.Feature == configuration.Feature)?.DistinctUsers ?? 0);
            return new AiFeatureSummaryDto(
                configuration.Feature,
                configuration.Provider,
                configuration.Configured,
                configuration.Models,
                AiUsageAggregates.Status(configuration.Configured, totals),
                totals,
                lastUsed.TryGetValue(configuration.Feature, out var last) ? last : null);
        }).ToList();

        return new AiReportOverviewDto(
            request.Days,
            period.From,
            period.To,
            metricsSince,
            AiUsageAggregates.ToTotals(currentRows, currentUsers),
            previousTotals,
            AiUsageAggregates.ToDaily(period, dailyRows),
            features);
    }
}
