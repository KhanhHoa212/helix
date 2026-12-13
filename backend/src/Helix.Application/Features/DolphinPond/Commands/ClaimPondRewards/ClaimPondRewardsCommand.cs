using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.DolphinPond.DTOs;
using Helix.Domain.Entities;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.DolphinPond.Commands.ClaimPondRewards;

/// <summary>
/// Pays study-day rewards and completed AI practice since adoption. There is no
/// daily practice cap: more study means more coins. Each activity is paid once, as are
/// the bonuses for full item sets, growing up and study streaks.
/// </summary>
public sealed record ClaimPondRewardsCommand : IRequest<PondClaimResultDto>;

public sealed class ClaimPondRewardsCommandHandler : IRequestHandler<ClaimPondRewardsCommand, PondClaimResultDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IDateTimeService _clock;

    public ClaimPondRewardsCommandHandler(IApplicationDbContext context, ICurrentUserService currentUser, IDateTimeService clock)
    {
        _context = context;
        _currentUser = currentUser;
        _clock = clock;
    }

    public async Task<PondClaimResultDto> Handle(ClaimPondRewardsCommand request, CancellationToken cancellationToken)
    {
        var studentId = PondStateReader.RequireStudentId(_currentUser);
        var today = PondCatalog.VietnamDate(_clock.UtcNow);
        var added = new List<DolphinCoinEntry>();

        await _context.ExecuteDolphinPondAsync(studentId, async token =>
        {
            var dolphin = await PondStateReader.RequireDolphinAsync(_context, studentId, token);
            PondStateReader.Settle(dolphin, today);
            var since = dolphin.CreatedAt;
            var rewards = new List<PondReward>();

            await PondLoginRewards.RecordAsync(_context, studentId, new DateTimeOffset(_clock.UtcNow, TimeSpan.Zero), token);
            await PondLoginRewards.PayAsync(_context, dolphin, added, token);
            await Helix.Application.Features.Vocabulary.VocabRewards.PayAsync(_context, dolphin, added, token);
            await ArcadeRewards.PayAsync(_context, dolphin, added, token);

            var activities = await CollectActivitiesAsync(studentId, dolphin.Id, since, token);
            var owned = (await _context.DolphinInventoryItems
                    .Where(i => i.DolphinId == dolphin.Id && i.Quantity > 0)
                    .Select(i => i.ItemKey)
                    .ToListAsync(token))
                .ToHashSet(StringComparer.Ordinal);
            activities.AddRange(PondCatalog.CollectionActivities(owned, dolphin.WeightGrams, dolphin.CheckInStreak, PondCatalog.Stage(dolphin)));
            var keys = activities.Select(a => a.SourceKey).ToList();
            var paid = await _context.DolphinCoinEntries
                .Where(e => e.DolphinId == dolphin.Id && keys.Contains(e.SourceKey))
                .Select(e => e.SourceKey)
                .ToListAsync(token);
            rewards.AddRange(PondCatalog.Unpaid(activities, paid));

            foreach (var reward in rewards)
            {
                var entry = new DolphinCoinEntry
                {
                    DolphinId = dolphin.Id,
                    SourceKey = reward.SourceKey,
                    SourceType = reward.SourceType,
                    Amount = reward.Amount,
                    Detail = reward.Detail,
                };
                _context.DolphinCoinEntries.Add(entry);
                added.Add(entry);
                dolphin.CoinBalance = checked(dolphin.CoinBalance + reward.Amount);
                dolphin.CoinsEarnedTotal = checked(dolphin.CoinsEarnedTotal + reward.Amount);
            }

            await _context.SaveChangesAsync(token);
        }, cancellationToken);

        var state = await PondStateReader.ReadAsync(_context, studentId, today, cancellationToken);
        return new PondClaimResultDto(added.Select(PondStateReader.Entry).ToList(), added.Sum(e => e.Amount), state);
    }

    private async Task<List<PondActivity>> CollectActivitiesAsync(long studentId, long dolphinId, DateTimeOffset since, CancellationToken token)
    {
        var activities = new List<PondActivity>();

        var practice = await _context.AiPracticeSessions.AsNoTracking()
            .Where(p => p.StudentId == studentId && p.Status == "Completed" && p.CompletedAt != null &&
                p.CompletedAt >= since && p.SummaryFeedbackJson != null && p.OverallScore != null)
            .Where(p => !_context.DolphinCoinEntries.Any(e => e.DolphinId == dolphinId &&
                e.SourceKey == "practice:" + p.Id))
            .Select(p => new { p.Id, p.ScenarioTitle,
                Turns = p.Turns.Where(t => t.CreatedAt >= p.CreatedAt && t.CreatedAt <= p.CompletedAt).ToList() })
            .ToListAsync(token);
        activities.AddRange(practice.Select(p => new PondActivity(
            FormattableString.Invariant($"practice:{p.Id}"), "practice",
            PondCatalog.PracticeCoins(p.Turns), Trim(p.ScenarioTitle))));

        return activities;
    }

    private static string? Trim(string? text) =>
        string.IsNullOrWhiteSpace(text) ? null : text.Length <= 200 ? text : text[..200];
}
