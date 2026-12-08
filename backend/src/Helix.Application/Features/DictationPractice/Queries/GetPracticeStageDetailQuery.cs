using FluentValidation;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.DictationPractice.DTOs;
using Helix.Application.Features.DictationPractice.Helpers;
using Helix.Domain.Entities;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.DictationPractice.Queries.GetPracticeStageDetail;

public sealed record GetPracticeStageDetailQuery(long DeckId) : IRequest<PracticeStageDetailDto>;

public sealed class GetPracticeStageDetailQueryValidator : AbstractValidator<GetPracticeStageDetailQuery>
{
    public GetPracticeStageDetailQueryValidator()
    {
        RuleFor(x => x.DeckId).GreaterThan(0);
    }
}

public sealed class GetPracticeStageDetailQueryHandler
    : IRequestHandler<GetPracticeStageDetailQuery, PracticeStageDetailDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;

    public GetPracticeStageDetailQueryHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser)
    {
        _context = context;
        _currentUser = currentUser;
    }

    public async Task<PracticeStageDetailDto> Handle(
        GetPracticeStageDetailQuery request,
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

        var deckAttempts = _context.DictationGameAttempts is not null
            ? await _context.DictationGameAttempts
                .AsNoTracking()
                .Where(a => a.StudentId == studentId && a.DeckId == deck.Id)
                .ToListAsync(cancellationToken)
            : [];

        var listenAttempts = deckAttempts.Where(a => a.GameMode == "ListenAndType").ToList();
        var meaningAttempts = deckAttempts.Where(a => a.GameMode == "MeaningRecall").ToList();

        var items = deck.Items
            .OrderBy(i => i.OrderIndex)
            .Select(i => new PracticeItemDto(
                Id: i.Id,
                OrderIndex: i.OrderIndex,
                EnglishText: i.EnglishText,
                VietnameseMeaning: i.VietnameseMeaning,
                IpaTranscription: i.IpaTranscription,
                GrammarNote: i.GrammarNote,
                DefaultVoiceName: i.DefaultVoiceName,
                DifficultyRank: i.DifficultyRank,
                FocusWords: DictationGameScoringHelper.ParseFocusWords(i.FocusWordsJson)))
            .ToList();

        return new PracticeStageDetailDto(
            Id: deck.Id,
            Slug: deck.Slug,
            Title: deck.Title,
            Description: deck.Description,
            Category: deck.Category,
            CefrLevel: deck.CefrLevel,
            TopicTag: deck.TopicTag,
            EstimatedMinutes: deck.EstimatedMinutes,
            Source: deck.Source,
            BestStarsListen: listenAttempts.Count > 0 ? listenAttempts.Max(a => a.StarsEarned) : 0,
            BestAccuracyListen: listenAttempts.Count > 0 ? listenAttempts.Max(a => a.AccuracyPercent) : 0,
            BestStarsMeaning: meaningAttempts.Count > 0 ? meaningAttempts.Max(a => a.StarsEarned) : 0,
            BestAccuracyMeaning: meaningAttempts.Count > 0 ? meaningAttempts.Max(a => a.AccuracyPercent) : 0,
            Items: items,
            GradeBand: string.IsNullOrWhiteSpace(deck.GradeBand)
                ? DictationGameScoringHelper.DeriveGradeBand(deck.CefrLevel)
                : deck.GradeBand);
    }
}
