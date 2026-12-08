using System.Text.Json;
using System.Text.RegularExpressions;
using FluentValidation;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.DictationPractice.DTOs;
using Helix.Application.Features.DictationPractice.Helpers;
using Helix.Domain.Entities;
using MediatR;

namespace Helix.Application.Features.DictationPractice.Commands.CreateCustomPracticeDeck;

public sealed record CustomDeckItemInput(
    string EnglishText,
    string? VietnameseMeaning = null,
    IReadOnlyList<FocusWordDto>? FocusWords = null);

public sealed record CreateCustomPracticeDeckCommand(
    string Title,
    string CefrLevel,
    IReadOnlyList<CustomDeckItemInput> Items) : IRequest<PracticeStageDetailDto>;

public sealed class CreateCustomPracticeDeckCommandValidator : AbstractValidator<CreateCustomPracticeDeckCommand>
{
    public CreateCustomPracticeDeckCommandValidator()
    {
        RuleFor(x => x.Title)
            .NotEmpty()
            .MaximumLength(200);

        RuleFor(x => x.CefrLevel)
            .Must(v => v is "A1" or "A2" or "B1" or "B2" or "C1" or "C2")
            .WithMessage("CEFR level must be between A1 and C2.");

        RuleFor(x => x.Items)
            .NotNull()
            .NotEmpty()
            .Must(items => items.Count <= 100)
            .WithMessage("A custom deck can contain between 1 and 100 items.");

        RuleForEach(x => x.Items).ChildRules(item =>
        {
            item.RuleFor(i => i.EnglishText).NotEmpty().MaximumLength(600);
            item.RuleFor(i => i.VietnameseMeaning).MaximumLength(600);
        });
    }
}

public sealed partial class CreateCustomPracticeDeckCommandHandler
    : IRequestHandler<CreateCustomPracticeDeckCommand, PracticeStageDetailDto>
{
    private static readonly HashSet<string> StopWords = new(StringComparer.OrdinalIgnoreCase)
    {
        "the", "and", "for", "that", "this", "with", "have", "has", "had",
        "been", "from", "they", "them", "their", "were", "what", "when",
        "where", "which", "will", "would", "could", "should", "there", "about",
        "these", "those"
    };

    private static readonly JsonSerializerOptions CamelCaseJson = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase
    };

    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;

    public CreateCustomPracticeDeckCommandHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser)
    {
        _context = context;
        _currentUser = currentUser;
    }

    [GeneratedRegex(@"[a-zA-Z]+")]
    private static partial Regex AlphaWordRegex();

    public async Task<PracticeStageDetailDto> Handle(
        CreateCustomPracticeDeckCommand request,
        CancellationToken cancellationToken)
    {
        if (!_currentUser.IsAuthenticated || !long.TryParse(_currentUser.UserId, out var studentId))
        {
            throw new UnauthorizedAccessException();
        }

        var cefr = request.CefrLevel.Trim().ToUpperInvariant();
        var difficultyRank = cefr is "A1" ? 1 : cefr is "A2" or "B1" ? 2 : 3;
        var title = request.Title.Trim();
        if (title.Length > 200) title = title[..200];

        var rawSlug = $"custom-{studentId}-{Guid.NewGuid():N}";
        var slug = rawSlug.Length <= 120 ? rawSlug : rawSlug[..120];

        var practiceItems = request.Items
            .Select((item, idx) =>
            {
                var english = item.EnglishText.Trim();
                if (english.Length > 600) english = english[..600];

                var meaning = string.IsNullOrWhiteSpace(item.VietnameseMeaning)
                    ? english
                    : item.VietnameseMeaning.Trim();
                if (meaning.Length > 600) meaning = meaning[..600];

                var focusWords = item.FocusWords is { Count: > 0 }
                    ? item.FocusWords
                        .Where(fw => !string.IsNullOrWhiteSpace(fw.Word))
                        .Take(5)
                        .Select(fw => new FocusWordDto(
                            Word: fw.Word.Trim(),
                            Ipa: fw.Ipa,
                            MeaningVi: string.IsNullOrWhiteSpace(fw.MeaningVi) ? meaning : fw.MeaningVi.Trim()))
                        .ToList()
                    : ExtractFocusWords(english, meaning);

                return new PracticeItem
                {
                    OrderIndex = idx + 1,
                    EnglishText = english,
                    VietnameseMeaning = meaning,
                    DefaultVoiceName = "en-US-JennyNeural",
                    DifficultyRank = difficultyRank,
                    FocusWordsJson = JsonSerializer.Serialize(focusWords, CamelCaseJson),
                    HintsJson = JsonSerializer.Serialize(new
                    {
                        wordCount = english.Split(' ', StringSplitOptions.RemoveEmptyEntries).Length
                    })
                };
            })
            .ToList();

        var deck = new PracticeDeck
        {
            Slug = slug,
            Title = title,
            Description = $"Custom grammar & vocabulary deck ({practiceItems.Count} items).",
            Category = "CustomGrammar",
            CefrLevel = cefr,
            GradeBand = DictationGameScoringHelper.DeriveGradeBand(cefr),
            TopicTag = "Custom",
            EstimatedMinutes = Math.Max(1, (int)Math.Ceiling(practiceItems.Count * 0.7)),
            SortOrder = 0,
            Source = "AiGenerated",
            OwnerStudentId = studentId,
            IsPublished = true,
            Items = practiceItems
        };

        _context.PracticeDecks.Add(deck);
        await _context.SaveChangesAsync(cancellationToken);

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
            BestStarsListen: 0,
            BestAccuracyListen: 0,
            BestStarsMeaning: 0,
            BestAccuracyMeaning: 0,
            Items: deck.Items
                .OrderBy(i => i.OrderIndex)
                .Select(i => new PracticeItemDto(
                    i.Id,
                    i.OrderIndex,
                    i.EnglishText,
                    i.VietnameseMeaning,
                    i.IpaTranscription,
                    i.GrammarNote,
                    i.DefaultVoiceName,
                    i.DifficultyRank,
                    DictationGameScoringHelper.ParseFocusWords(i.FocusWordsJson)))
                .ToList(),
            GradeBand: deck.GradeBand);
    }

    private static List<FocusWordDto> ExtractFocusWords(string englishText, string vietnameseMeaning)
    {
        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var result = new List<FocusWordDto>();

        foreach (Match match in AlphaWordRegex().Matches(englishText))
        {
            var token = match.Value.ToLowerInvariant();
            if (token.Length < 3 || StopWords.Contains(token) || !seen.Add(token))
            {
                continue;
            }

            result.Add(new FocusWordDto(token, null, vietnameseMeaning));
            if (result.Count >= 5) break;
        }

        if (result.Count == 0 && !string.IsNullOrWhiteSpace(englishText))
        {
            result.Add(new FocusWordDto(englishText.Split(' ')[0], null, vietnameseMeaning));
        }

        return result;
    }
}
