using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.DolphinPond.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.DolphinPond.Commands.ClaimPondRewards;

/// <summary>
/// Pays today's check-in and every lesson, submission, returned score and AI
/// practice session finished since the dolphin was adopted. There is no daily
/// cap: more study means more coins. Each activity is paid once, and so are
/// the bonuses for full item sets, growing up and check-in streaks.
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

            var checkIn = PondCatalog.CheckIn(today, dolphin.LastCheckInDate, dolphin.CheckInStreak);
            if (checkIn is { } daily)
            {
                rewards.Add(daily.Reward);
                dolphin.LastCheckInDate = today;
                dolphin.CheckInStreak = daily.Streak;
            }

            var activities = await CollectActivitiesAsync(studentId, since, token);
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

    private async Task<List<PondActivity>> CollectActivitiesAsync(long studentId, DateTimeOffset since, CancellationToken token)
    {
        var activities = new List<PondActivity>();

        var attendance = await _context.AttendanceRecords.AsNoTracking()
            .Where(a => a.StudentId == studentId && a.RecordedAt != null && a.RecordedAt >= since &&
                        (a.Status == AttendanceStatus.Present || a.Status == AttendanceStatus.Late))
            .Select(a => new { a.Id, a.Status })
            .ToListAsync(token);
        activities.AddRange(attendance.Select(a => new PondActivity(
            FormattableString.Invariant($"attendance:{a.Id}"), "attendance",
            PondCatalog.AttendanceCoins(a.Status == AttendanceStatus.Late), null)));

        var submissions = await _context.Submissions.AsNoTracking()
            .Where(s => s.StudentId == studentId && s.SubmittedAt != null && s.SubmittedAt >= since &&
                        s.Status != SubmissionStatus.NotSubmitted)
            .Select(s => new { s.Id, s.Assignment.Title })
            .ToListAsync(token);
        activities.AddRange(submissions.Select(s => new PondActivity(
            FormattableString.Invariant($"submission:{s.Id}"), "submission", PondCatalog.SubmissionReward, Trim(s.Title))));

        var scores = await _context.Grades.AsNoTracking()
            .Where(g => g.IsCurrent && g.GradedAt >= since &&
                        g.Submission.StudentId == studentId && g.Submission.Status == SubmissionStatus.Returned)
            .Select(g => new { g.SubmissionId, g.Score, g.Submission.Assignment.MaxScore, g.Submission.Assignment.Title })
            .ToListAsync(token);
        activities.AddRange(scores.Select(g => new PondActivity(
            FormattableString.Invariant($"score:{g.SubmissionId}"), "score",
            PondCatalog.ScoreCoins(g.Score, g.MaxScore), Trim(g.Title))));

        var practice = await _context.AiPracticeSessions.AsNoTracking()
            .Where(p => p.StudentId == studentId && p.Status == "Completed" && p.CompletedAt != null && p.CompletedAt >= since)
            .Select(p => new { p.Id, p.CreatedAt, p.CompletedAt, p.ScenarioTitle })
            .ToListAsync(token);
        activities.AddRange(practice.Select(p => new PondActivity(
            FormattableString.Invariant($"practice:{p.Id}"), "practice",
            PondCatalog.PracticeCoins(p.CreatedAt, p.CompletedAt!.Value), Trim(p.ScenarioTitle))));

        return activities;
    }

    private static string? Trim(string? text) =>
        string.IsNullOrWhiteSpace(text) ? null : text.Length <= 200 ? text : text[..200];
}
