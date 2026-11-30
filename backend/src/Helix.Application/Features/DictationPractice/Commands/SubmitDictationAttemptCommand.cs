using System.Text.Json;
using FluentValidation;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.DictationPractice.DTOs;
using Helix.Application.Features.DictationPractice.Helpers;
using Helix.Domain.Entities;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.DictationPractice.Commands.SubmitDictationAttempt;

public sealed record SubmitDictationAttemptCommand(
    long DeckId,
    string GameMode,
    string PlayStyle,
    string BlankStrategy,
    int DurationSeconds,
    int HintsUsedCount,
    int HeartsRemaining,
    bool IsCompleted,
    IReadOnlyList<SubmitDictationItemInput> Items) : IRequest<SubmitDictationAttemptResultDto>;

public sealed class SubmitDictationAttemptCommandValidator : AbstractValidator<SubmitDictationAttemptCommand>
{
    public SubmitDictationAttemptCommandValidator()
    {
        RuleFor(x => x.DeckId).GreaterThan(0);
        RuleFor(x => x.GameMode)
            .Must(m => m is "ListenAndType" or "MeaningRecall")
            .WithMessage("GameMode must be ListenAndType or MeaningRecall.");
        RuleFor(x => x.PlayStyle)
            .Must(s => s is "Challenge" or "Chill")
            .WithMessage("PlayStyle must be Challenge or Chill.");
        RuleFor(x => x.BlankStrategy)
            .Must(b => b is "QuickFill" or "FullSentence")
            .WithMessage("BlankStrategy must be QuickFill or FullSentence.");
        RuleFor(x => x.DurationSeconds).InclusiveBetween(0, 7200);
        RuleFor(x => x.HintsUsedCount).InclusiveBetween(0, 200);
        RuleFor(x => x.HeartsRemaining).InclusiveBetween(0, 5);
        RuleFor(x => x.Items).NotNull().NotEmpty();
    }
}

public sealed class SubmitDictationAttemptCommandHandler
    : IRequestHandler<SubmitDictationAttemptCommand, SubmitDictationAttemptResultDto>
{
    private static readonly JsonSerializerOptions CamelCaseJson = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase
    };

    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IDateTimeService _clock;

    public SubmitDictationAttemptCommandHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser,
        IDateTimeService clock)
    {
        _context = context;
        _currentUser = currentUser;
        _clock = clock;
    }

    public async Task<SubmitDictationAttemptResultDto> Handle(
        SubmitDictationAttemptCommand request,
        CancellationToken cancellationToken)
    {
        if (!_currentUser.IsAuthenticated || !long.TryParse(_currentUser.UserId, out var studentId))
        {
            throw new UnauthorizedAccessException();
        }

        var deck = await _context.PracticeDecks
            .AsNoTracking()
            .Include(d => d.Items)
            .FirstOrDefaultAsync(
                d => d.Id == request.DeckId &&
                     d.IsPublished &&
                     (d.Source == "System" || d.OwnerStudentId == studentId),
                cancellationToken);

        if (deck is null)
        {
            throw new NotFoundException(nameof(PracticeDeck), request.DeckId);
        }

        var orderedItems = deck.Items.OrderBy(i => i.OrderIndex).ToList();
        if (orderedItems.Count == 0)
        {
            throw new ConflictException("Practice stage does not contain any items.");
        }

        var deckSources = await _context.PracticeDecks
            .AsNoTracking()
            .Where(d => d.IsPublished && (d.Source == "System" || d.OwnerStudentId == studentId))
            .Select(d => new { d.Id, d.Source })
            .ToDictionaryAsync(d => d.Id, d => d.Source, cancellationToken);

        var existingAttempts = await _context.DictationGameAttempts
            .AsNoTracking()
            .Where(a => a.StudentId == studentId)
            .ToListAsync(cancellationToken);

        var priorStats = DictationGameScoringHelper.ComputePlayerStats(
            existingAttempts,
            deckSources,
            deckSources.Count);

        var priorBestStarsForMode = existingAttempts
            .Where(a => a.DeckId == deck.Id && a.GameMode == request.GameMode)
            .Select(a => a.StarsEarned)
            .DefaultIfEmpty(0)
            .Max();

        var inputByItemId = request.Items
            .GroupBy(i => i.ItemId)
            .ToDictionary(g => g.Key, g => g.Last());

        var itemsToGrade = orderedItems
            .Where(i => inputByItemId.ContainsKey(i.Id))
            .ToList();

        if (itemsToGrade.Count == 0)
        {
            throw new ConflictException("Submitted items do not belong to this practice stage.");
        }

        var itemResults = new List<SubmitDictationItemResultDto>(itemsToGrade.Count);
        var correctCount = 0;
        var currentCombo = 0;
        var maxCombo = 0;
        var baseXp = 0;
        var comboBonusXp = 0;
        var speedBonusXp = 0;

        var perItemBaseValue = request.GameMode == "MeaningRecall" && request.BlankStrategy == "FullSentence"
            ? 25
            : 20;

        foreach (var item in itemsToGrade)
        {
            inputByItemId.TryGetValue(item.Id, out var submitted);
            var submittedText = submitted?.SubmittedText?.Trim() ?? string.Empty;
            var isCorrect = DictationGameScoringHelper.IsSentenceMatch(item.EnglishText, submittedText);

            if (isCorrect)
            {
                correctCount++;
                currentCombo++;
                if (currentCombo > maxCombo) maxCombo = currentCombo;

                baseXp += perItemBaseValue;
                if (currentCombo >= 3) comboBonusXp += 10;
                else if (currentCombo == 2) comboBonusXp += 5;

                if (submitted?.UsedSpeedBonus == true) speedBonusXp += 5;
            }
            else
            {
                currentCombo = 0;
            }

            itemResults.Add(new SubmitDictationItemResultDto(
                ItemId: item.Id,
                ExpectedText: item.EnglishText,
                SubmittedText: submittedText,
                IsCorrect: isCorrect,
                VietnameseMeaning: item.VietnameseMeaning,
                GrammarNote: item.GrammarNote));
        }

        var accuracyPercent = (int)Math.Round(correctCount * 100.0 / itemsToGrade.Count, MidpointRounding.AwayFromZero);
        var effectiveCompleted = request.IsCompleted &&
                                 !(request.PlayStyle == "Challenge" && request.HeartsRemaining == 0);
        var (starsEarned, rankGrade) = DictationGameScoringHelper.ComputeStarsAndRank(accuracyPercent, effectiveCompleted);

        var clearBonusXp = starsEarned switch
        {
            3 => 50,
            2 => 35,
            1 => 25,
            _ => 0
        };

        var styleMultiplier = request.PlayStyle == "Chill" ? 0.75 : 1.0;
        var scaledSubtotal = (int)Math.Round((baseXp + comboBonusXp + speedBonusXp + clearBonusXp) * styleMultiplier);
        var hintPenalty = Math.Min(request.HintsUsedCount * 3, Math.Max(0, scaledSubtotal - correctCount * 10));
        var totalXp = Math.Max(correctCount * 10, scaledSubtotal - hintPenalty);

        var completedAt = new DateTimeOffset(_clock.UtcNow, TimeSpan.Zero);

        var attempt = new DictationGameAttempt
        {
            StudentId = studentId,
            DeckId = deck.Id,
            GameMode = request.GameMode,
            PlayStyle = request.PlayStyle,
            BlankStrategy = request.BlankStrategy,
            TotalItems = itemsToGrade.Count,
            CorrectItems = correctCount,
            AccuracyPercent = accuracyPercent,
            ScoreXp = totalXp,
            MaxCombo = maxCombo,
            StarsEarned = starsEarned,
            RankGrade = rankGrade,
            DurationSeconds = request.DurationSeconds,
            HintsUsedCount = request.HintsUsedCount,
            HeartsRemaining = request.HeartsRemaining,
            IsCompleted = effectiveCompleted,
            ItemResultsJson = JsonSerializer.Serialize(itemResults, CamelCaseJson),
            CompletedAt = completedAt
        };

        _context.DictationGameAttempts.Add(attempt);
        await _context.SaveChangesAsync(cancellationToken);

        // Compute fair, non-farmable Dolphin coins: 0 on 0 correct items, daily top-up cap per deck (max 40/deck/VN day).
        var vnToday = Helix.Application.Features.DolphinPond.PondCatalog.VietnamDate(_clock.UtcNow);
        var vnTodayStart = new DateTimeOffset(vnToday.ToDateTime(TimeOnly.MinValue), TimeSpan.FromHours(7));
        var rawCoinReward = Helix.Application.Features.DolphinPond.ArcadeRewards.ComputeCoinReward(
            correctCount, accuracyPercent, request.PlayStyle);
        var todayAttemptKeys = existingAttempts
            .Where(a => a.DeckId == deck.Id && a.CompletedAt >= vnTodayStart)
            .Select(a => Helix.Application.Features.DolphinPond.ArcadeRewards.AttemptKey(a.Id))
            .Distinct(StringComparer.Ordinal)
            .ToList();
        var actualCoinsCredited = 0;

        if (rawCoinReward > 0 && _context.StudentDolphins is not null && _context.DolphinCoinEntries is not null)
        {
            await _context.ExecuteDolphinPondAsync(studentId, async token =>
            {
                var dolphin = await _context.StudentDolphins.FirstOrDefaultAsync(d => d.StudentId == studentId, token);
                if (dolphin is null) return;

                var alreadyPaidToday = todayAttemptKeys.Count == 0
                    ? 0
                    : await _context.DolphinCoinEntries.AsNoTracking()
                        .Where(e => e.DolphinId == dolphin.Id && todayAttemptKeys.Contains(e.SourceKey))
                        .SumAsync(e => e.Amount, token);
                var eligibleCoins = Math.Max(0, rawCoinReward - alreadyPaidToday);
                if (eligibleCoins <= 0) return;

                var coinKey = Helix.Application.Features.DolphinPond.ArcadeRewards.AttemptKey(attempt.Id);
                var alreadyCredited = await _context.DolphinCoinEntries.AsNoTracking()
                    .AnyAsync(e => e.DolphinId == dolphin.Id && e.SourceKey == coinKey, token);
                if (alreadyCredited) return;

                var coinEntry = new DolphinCoinEntry
                {
                    DolphinId = dolphin.Id,
                    SourceKey = coinKey,
                    SourceType = Helix.Application.Features.DolphinPond.ArcadeRewards.SourceType,
                    Amount = eligibleCoins,
                    Detail = $"{request.GameMode}: {accuracyPercent}% accuracy"
                };
                _context.DolphinCoinEntries.Add(coinEntry);
                dolphin.CoinBalance = checked(dolphin.CoinBalance + eligibleCoins);
                dolphin.CoinsEarnedTotal = checked(dolphin.CoinsEarnedTotal + eligibleCoins);
                await _context.SaveChangesAsync(token);
                actualCoinsCredited = eligibleCoins;
            }, cancellationToken);
        }

        var allAttemptsAfterSave = existingAttempts.Concat([attempt]).ToList();
        var updatedStats = DictationGameScoringHelper.ComputePlayerStats(
            allAttemptsAfterSave,
            deckSources,
            deckSources.Count);

        var newlyUnlockedBadges = updatedStats.UnlockedBadges
            .Except(priorStats.UnlockedBadges, StringComparer.Ordinal)
            .ToList();

        return new SubmitDictationAttemptResultDto(
            AttemptId: attempt.Id,
            DeckId: deck.Id,
            GameMode: attempt.GameMode,
            PlayStyle: attempt.PlayStyle,
            TotalItems: attempt.TotalItems,
            CorrectItems: attempt.CorrectItems,
            AccuracyPercent: attempt.AccuracyPercent,
            ScoreXp: attempt.ScoreXp,
            BaseXp: baseXp,
            ComboBonusXp: comboBonusXp,
            ClearBonusXp: clearBonusXp,
            SpeedBonusXp: speedBonusXp,
            MaxCombo: attempt.MaxCombo,
            StarsEarned: attempt.StarsEarned,
            RankGrade: attempt.RankGrade,
            IsCompleted: attempt.IsCompleted,
            IsNewBestStars: starsEarned > priorBestStarsForMode,
            NewlyUnlockedBadges: newlyUnlockedBadges,
            ItemResults: itemResults,
            UpdatedStats: updatedStats,
            CoinsEarned: actualCoinsCredited);
    }

    internal static int ComputeCoinReward(int correctCount, int accuracyPercent, string playStyle) =>
        Helix.Application.Features.DolphinPond.ArcadeRewards.ComputeCoinReward(
            correctCount, accuracyPercent, playStyle);
}
