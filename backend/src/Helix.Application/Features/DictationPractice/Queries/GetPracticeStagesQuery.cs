using FluentValidation;
using Helix.Application.Common.Responses;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.DictationPractice.DTOs;
using Helix.Application.Features.DictationPractice.Helpers;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.DictationPractice.Queries.GetPracticeStages;

public sealed record GetPracticeStagesQuery(
    string? CefrLevel = null,
    string? Category = null,
    string? Source = null,
    string? Search = null,
    int PageNumber = 1,
    int PageSize = 12) : IRequest<PracticeStagesFeedResponseDto>;

public sealed class GetPracticeStagesQueryValidator : AbstractValidator<GetPracticeStagesQuery>
{
    public GetPracticeStagesQueryValidator()
    {
        RuleFor(x => x.PageNumber).GreaterThan(0);
        RuleFor(x => x.PageSize).InclusiveBetween(1, 100);
        RuleFor(x => x.CefrLevel)
            .Must(v => string.IsNullOrWhiteSpace(v) || v is "A1" or "A2" or "B1" or "B2" or "C1" or "C2")
            .WithMessage("Invalid CEFR level filter.");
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

    public GetPracticeStagesQueryHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser)
    {
        _context = context;
        _currentUser = currentUser;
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

        var totalPublishedDecks = await baseQuery.CountAsync(cancellationToken);

        var deckSourceMap = await baseQuery
            .Select(d => new { d.Id, d.Source })
            .ToDictionaryAsync(d => d.Id, d => d.Source, cancellationToken);

        var filteredQuery = baseQuery;

        if (!string.IsNullOrWhiteSpace(request.CefrLevel))
        {
            var cefr = request.CefrLevel.Trim().ToUpperInvariant();
            filteredQuery = filteredQuery.Where(d => d.CefrLevel == cefr);
        }

        if (!string.IsNullOrWhiteSpace(request.Category))
        {
            var category = request.Category.Trim();
            filteredQuery = filteredQuery.Where(d => d.Category == category);
        }

        if (!string.IsNullOrWhiteSpace(request.Source))
        {
            var source = request.Source.Trim();
            filteredQuery = filteredQuery.Where(d => d.Source == source);
        }

        if (!string.IsNullOrWhiteSpace(request.Search))
        {
            var term = request.Search.Trim().ToLowerInvariant();
            filteredQuery = filteredQuery.Where(d =>
                d.Title.ToLower().Contains(term) ||
                d.Description.ToLower().Contains(term) ||
                d.TopicTag.ToLower().Contains(term));
        }

        var totalCount = await filteredQuery.CountAsync(cancellationToken);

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

        var allAttempts = _context.DictationGameAttempts is not null
            ? await _context.DictationGameAttempts
                .AsNoTracking()
                .Where(a => a.StudentId == studentId)
                .ToListAsync(cancellationToken)
            : [];

        var attemptsByDeck = allAttempts
            .GroupBy(a => a.DeckId)
            .ToDictionary(g => g.Key, g => g.ToList());

        var stageItems = pagedDecks.Select(d =>
        {
            attemptsByDeck.TryGetValue(d.Id, out var deckAttempts);
            var listenAttempts = deckAttempts?
                .Where(a => a.GameMode == "ListenAndType")
                .ToList() ?? [];
            var meaningAttempts = deckAttempts?
                .Where(a => a.GameMode == "MeaningRecall")
                .ToList() ?? [];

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
                LastPlayedAt: deckAttempts is { Count: > 0 } ? deckAttempts.Max(a => a.CompletedAt) : null);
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
