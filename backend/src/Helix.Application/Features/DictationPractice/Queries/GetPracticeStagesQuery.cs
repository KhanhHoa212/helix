using FluentValidation;
using Helix.Application.Common.Responses;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.DictationPractice.DTOs;
using Helix.Application.Features.DictationPractice.Helpers;
using Helix.Application.Features.DolphinPond;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.DictationPractice.Queries.GetPracticeStages;

public sealed record GetPracticeStagesQuery(
    string? CefrLevel = null,
    string? Category = null,
    string? Source = null,
    string? Search = null,
    int PageNumber = 1,
    int PageSize = 12,
    string? GradeBand = null) : IRequest<PracticeStagesFeedResponseDto>;

public sealed class GetPracticeStagesQueryValidator : AbstractValidator<GetPracticeStagesQuery>
{
    public GetPracticeStagesQueryValidator()
    {
        RuleFor(x => x.PageNumber).GreaterThan(0);
        RuleFor(x => x.PageSize).InclusiveBetween(1, 100);
        RuleFor(x => x.CefrLevel)
            .Must(v => string.IsNullOrWhiteSpace(v) || v is "A1" or "A2" or "B1" or "B2" or "C1" or "C2")
            .WithMessage("Invalid CEFR level filter.");
        RuleFor(x => x.GradeBand)
            .Must(v => string.IsNullOrWhiteSpace(v) || DictationGameScoringHelper.NormalizeGradeBandFilter(v) is not null)
            .WithMessage("Invalid grade band filter.");
        RuleFor(x => x.Source)
            .Must(v => string.IsNullOrWhiteSpace(v) || v is "System" or "AiGenerated")
            .WithMessage("Invalid stage source filter.");
    }
}

public sealed class GetPracticeStagesQueryHandler
    : IRequestHandler<GetPracticeStagesQuery, PracticeStagesFeedResponseDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IDateTimeService? _clock;

    public GetPracticeStagesQueryHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser,
        IDateTimeService? clock = null)
    {
        _context = context;
        _currentUser = currentUser;
        _clock = clock;
    }

    public async Task<PracticeStagesFeedResponseDto> Handle(
        GetPracticeStagesQuery request,
        CancellationToken cancellationToken)
    {
        if (!_currentUser.IsAuthenticated || !long.TryParse(_currentUser.UserId, out var studentId))
        {
            throw new UnauthorizedAccessException();
        }

        var page = Math.Max(1, request.PageNumber);
        var size = Math.Clamp(request.PageSize, 1, 100);

        var baseQuery = _context.PracticeDecks
            .AsNoTracking()
            .Where(d => d.IsPublished && (d.Source == "System" || d.OwnerStudentId == studentId));

        var deckSourceMap = await baseQuery
            .Select(d => new { d.Id, d.Source })
            .ToDictionaryAsync(d => d.Id, d => d.Source, cancellationToken);
        var totalPublishedDecks = deckSourceMap.Count;

        var filteredQuery = baseQuery;
        var hasFilter = false;

        if (!string.IsNullOrWhiteSpace(request.CefrLevel))
        {
            var cefr = request.CefrLevel.Trim().ToUpperInvariant();
            filteredQuery = filteredQuery.Where(d => d.CefrLevel == cefr);
            hasFilter = true;
        }

        if (!string.IsNullOrWhiteSpace(request.GradeBand))
        {
            var band = DictationGameScoringHelper.NormalizeGradeBandFilter(request.GradeBand);
            if (band is not null)
            {
                filteredQuery = band switch
                {
                    "Cap1" => filteredQuery.Where(d => d.CefrLevel == "A1"),
                    "Cap2" => filteredQuery.Where(d => d.CefrLevel == "A2"),
                    "Cap3" => filteredQuery.Where(d =>
                        d.CefrLevel == "B1" || d.CefrLevel == "B2" || d.CefrLevel == "C1" || d.CefrLevel == "C2"),
                    _ => filteredQuery
                };
                hasFilter = true;
            }
        }

        if (!string.IsNullOrWhiteSpace(request.Category))
        {
            var category = request.Category.Trim();
            filteredQuery = filteredQuery.Where(d => d.Category == category);
            hasFilter = true;
        }

        if (!string.IsNullOrWhiteSpace(request.Source))
        {
            var source = request.Source.Trim();
            filteredQuery = filteredQuery.Where(d => d.Source == source);
            hasFilter = true;
        }

        if (!string.IsNullOrWhiteSpace(request.Search))
        {
            var term = request.Search.Trim().ToLowerInvariant();
            filteredQuery = filteredQuery.Where(d =>
                d.Title.ToLower().Contains(term) ||
                d.Description.ToLower().Contains(term) ||
                d.TopicTag.ToLower().Contains(term));
            hasFilter = true;
        }

        var totalCount = hasFilter
            ? await filteredQuery.CountAsync(cancellationToken)
            : totalPublishedDecks;

        var pagedDecks = await filteredQuery
            .OrderBy(d => d.SortOrder)
            .ThenByDescending(d => d.CreatedAt)
            .ThenBy(d => d.Id)
            .Skip((page - 1) * size)
            .Take(size)
            .Select(d => new
            {
                d.Id,
                d.Slug,
                d.Title,
                d.Description,
                d.Category,
                d.CefrLevel,
                d.TopicTag,
                d.EstimatedMinutes,
                ItemCount = d.Items.Count,
                d.Source
            })
            .ToListAsync(cancellationToken);

        // Project scalar columns only so historical ItemResultsJson payloads are not read for stats/badges.
        var allAttempts = _context.DictationGameAttempts is not null
            ? await _context.DictationGameAttempts
                .AsNoTracking()
                .Where(a => a.StudentId == studentId)
                .Select(a => new Helix.Domain.Entities.DictationGameAttempt
                {
                    Id = a.Id,
                    DeckId = a.DeckId,
                    StudentId = a.StudentId,
                    GameMode = a.GameMode,
                    StarsEarned = a.StarsEarned,
                    AccuracyPercent = a.AccuracyPercent,
                    ScoreXp = a.ScoreXp,
                    MaxCombo = a.MaxCombo,
                    IsCompleted = a.IsCompleted,
                    CorrectItems = a.CorrectItems,
                    PlayStyle = a.PlayStyle,
                    CompletedAt = a.CompletedAt
                })
                .ToListAsync(cancellationToken)
            : [];

        var attemptsByDeck = allAttempts
            .GroupBy(a => a.DeckId)
            .ToDictionary(g => g.Key, g => g.ToList());

        var today = PondCatalog.VietnamDate(_clock?.UtcNow ?? DateTime.UtcNow);

        var stageItems = pagedDecks.Select(d =>
        {
            attemptsByDeck.TryGetValue(d.Id, out var deckAttempts);
            var listenAttempts = deckAttempts?
                .Where(a => a.GameMode == "ListenAndType")
                .ToList() ?? [];
            var meaningAttempts = deckAttempts?
                .Where(a => a.GameMode == "MeaningRecall")
                .ToList() ?? [];
            var todayCoinsEarned = deckAttempts?
                .Where(a => a.CorrectItems > 0 && PondCatalog.VietnamDate(a.CompletedAt.UtcDateTime) == today)
                .Select(a => ArcadeRewards.ComputeCoinReward(a.CorrectItems, a.AccuracyPercent, a.PlayStyle))
                .DefaultIfEmpty(0)
                .Max() ?? 0;

            return new PracticeStageSummaryDto(
                Id: d.Id,
                Slug: d.Slug,
                Title: d.Title,
                Description: d.Description,
                Category: d.Category,
                CefrLevel: d.CefrLevel,
                TopicTag: d.TopicTag,
                EstimatedMinutes: d.EstimatedMinutes,
                ItemCount: d.ItemCount,
                Source: d.Source,
                BestStarsListen: listenAttempts.Count > 0 ? listenAttempts.Max(a => a.StarsEarned) : 0,
                BestAccuracyListen: listenAttempts.Count > 0 ? listenAttempts.Max(a => a.AccuracyPercent) : 0,
                BestStarsMeaning: meaningAttempts.Count > 0 ? meaningAttempts.Max(a => a.StarsEarned) : 0,
                BestAccuracyMeaning: meaningAttempts.Count > 0 ? meaningAttempts.Max(a => a.AccuracyPercent) : 0,
                AttemptsCount: deckAttempts?.Count ?? 0,
                LastPlayedAt: deckAttempts is { Count: > 0 } ? deckAttempts.Max(a => a.CompletedAt) : null,
                TodayCoinsEarned: todayCoinsEarned,
                GradeBand: DictationGameScoringHelper.DeriveGradeBand(d.CefrLevel));
        }).ToList();

        var stats = DictationGameScoringHelper.ComputePlayerStats(
            allAttempts,
            deckSourceMap,
            totalPublishedDecks);

        return new PracticeStagesFeedResponseDto(
            PlayerStats: stats,
            Stages: new PagedResponse<PracticeStageSummaryDto>
            {
                Items = stageItems,
                PageNumber = page,
                PageSize = size,
                TotalCount = totalCount
            });
    }
}
