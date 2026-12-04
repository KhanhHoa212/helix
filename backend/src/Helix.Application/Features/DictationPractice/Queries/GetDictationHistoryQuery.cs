using System.Text.Json;
using FluentValidation;
using Helix.Application.Common.Responses;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.DictationPractice.DTOs;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.DictationPractice.Queries.GetDictationHistory;

public sealed record GetDictationHistoryQuery(
    int PageNumber = 1,
    int PageSize = 10,
    string? GameMode = null) : IRequest<PagedResponse<DictationAttemptHistoryItemDto>>;

public sealed class GetDictationHistoryQueryValidator : AbstractValidator<GetDictationHistoryQuery>
{
    public GetDictationHistoryQueryValidator()
    {
        RuleFor(x => x.PageNumber).GreaterThan(0);
        RuleFor(x => x.PageSize).InclusiveBetween(1, 100);
        RuleFor(x => x.GameMode)
            .Must(v => string.IsNullOrWhiteSpace(v) || v is "ListenAndType" or "MeaningRecall")
            .WithMessage("Invalid game mode filter.");
    }
}

public sealed class GetDictationHistoryQueryHandler
    : IRequestHandler<GetDictationHistoryQuery, PagedResponse<DictationAttemptHistoryItemDto>>
{
    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNameCaseInsensitive = true,
    };

    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;

    public GetDictationHistoryQueryHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser)
    {
        _context = context;
        _currentUser = currentUser;
    }

    public async Task<PagedResponse<DictationAttemptHistoryItemDto>> Handle(
        GetDictationHistoryQuery request,
        CancellationToken cancellationToken)
    {
        if (!_currentUser.IsAuthenticated || !long.TryParse(_currentUser.UserId, out var studentId))
        {
            throw new UnauthorizedAccessException();
        }

        var page = Math.Max(1, request.PageNumber);
        var size = Math.Clamp(request.PageSize, 1, 100);

        var query = _context.DictationGameAttempts
            .AsNoTracking()
            .Where(a => a.StudentId == studentId);

        if (!string.IsNullOrWhiteSpace(request.GameMode))
        {
            var mode = request.GameMode.Trim();
            query = query.Where(a => a.GameMode == mode);
        }

        var totalCount = await query.CountAsync(cancellationToken);

        var rows = await query
            .OrderByDescending(a => a.CompletedAt)
            .ThenByDescending(a => a.Id)
            .Skip((page - 1) * size)
            .Take(size)
            .Select(a => new
            {
                a.Id,
                a.DeckId,
                DeckTitle = a.Deck.Title,
                CefrLevel = a.Deck.CefrLevel,
                a.GameMode,
                a.PlayStyle,
                a.BlankStrategy,
                a.CorrectItems,
                a.TotalItems,
                a.AccuracyPercent,
                a.ScoreXp,
                a.MaxCombo,
                a.StarsEarned,
                a.RankGrade,
                a.DurationSeconds,
                a.IsCompleted,
                a.CompletedAt,
                a.ItemResultsJson,
            })
            .ToListAsync(cancellationToken);

        var items = rows.Select(a => new DictationAttemptHistoryItemDto(
            a.Id,
            a.DeckId,
            a.DeckTitle,
            a.CefrLevel,
            a.GameMode,
            a.PlayStyle,
            a.BlankStrategy,
            a.CorrectItems,
            a.TotalItems,
            a.AccuracyPercent,
            a.ScoreXp,
            a.MaxCombo,
            a.StarsEarned,
            a.RankGrade,
            a.DurationSeconds,
            a.IsCompleted,
            a.CompletedAt,
            DeserializeItemResults(a.ItemResultsJson)))
            .ToList();

        return new PagedResponse<DictationAttemptHistoryItemDto>
        {
            Items = items,
            PageNumber = page,
            PageSize = size,
            TotalCount = totalCount
        };
    }

    private static IReadOnlyList<SubmitDictationItemResultDto> DeserializeItemResults(string? json)
    {
        if (string.IsNullOrWhiteSpace(json))
            return [];

        try
        {
            return JsonSerializer.Deserialize<List<SubmitDictationItemResultDto>>(json, JsonOptions) ?? [];
        }
        catch (JsonException)
        {
            return [];
        }
    }
}
