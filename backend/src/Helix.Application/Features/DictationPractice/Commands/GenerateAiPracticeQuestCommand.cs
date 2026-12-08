using System.Text.Json;
using FluentValidation;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiPractice.Queries.GetStudentAiContext;
using Helix.Application.Features.DictationPractice.DTOs;
using Helix.Application.Features.DictationPractice.Helpers;
using Helix.Domain.Entities;
using MediatR;

namespace Helix.Application.Features.DictationPractice.Commands.GenerateAiPracticeQuest;

public sealed record GenerateAiPracticeQuestCommand(
    string Topic,
    string CefrLevel = "A2",
    string Category = "DailyLife",
    int SentenceCount = 6) : IRequest<PracticeStageDetailDto>;

public sealed class GenerateAiPracticeQuestCommandValidator : AbstractValidator<GenerateAiPracticeQuestCommand>
{
    public GenerateAiPracticeQuestCommandValidator()
    {
        RuleFor(x => x.Topic).NotEmpty().MaximumLength(120);
        RuleFor(x => x.CefrLevel)
            .Must(v => v is "A1" or "A2" or "B1" or "B2" or "C1" or "C2")
            .WithMessage("CEFR level must be between A1 and C2.");
        RuleFor(x => x.SentenceCount).InclusiveBetween(4, 10);
        RuleFor(x => x.Category).MaximumLength(60);
    }
}

public sealed class GenerateAiPracticeQuestCommandHandler
    : IRequestHandler<GenerateAiPracticeQuestCommand, PracticeStageDetailDto>
{
    private static readonly string[] NeuralVoices =
    [
        "en-US-JennyNeural",
        "en-US-GuyNeural",
        "en-GB-SoniaNeural",
        "en-US-AriaNeural"
    ];

    private static readonly JsonSerializerOptions CamelCaseJson = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase
    };

    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IAiPersonalizationService _aiService;
    private readonly ISender _sender;

    public GenerateAiPracticeQuestCommandHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser,
        IAiPersonalizationService aiService,
        ISender sender)
    {
        _context = context;
        _currentUser = currentUser;
        _aiService = aiService;
        _sender = sender;
    }

    public async Task<PracticeStageDetailDto> Handle(
        GenerateAiPracticeQuestCommand request,
        CancellationToken cancellationToken)
    {
        if (!_currentUser.IsAuthenticated || !long.TryParse(_currentUser.UserId, out var studentId))
        {
            throw new UnauthorizedAccessException();
        }

        var topic = request.Topic.Trim();
        var cefr = string.IsNullOrWhiteSpace(request.CefrLevel) ? "A2" : request.CefrLevel.Trim().ToUpperInvariant();
        var category = NormalizeCategory(request.Category);
        var count = Math.Clamp(request.SentenceCount, 4, 10);

        var studentContext = await _sender.Send(new GetStudentAiContextQuery(), cancellationToken);
        var generated = await _aiService.GenerateDictationDeckAsync(
            studentContext,
            topic,
            cefr,
            count,
            cancellationToken);

        if (generated.Items is null || generated.Items.Count == 0)
        {
            throw new ConflictException("Could not generate practice sentences for this topic. Please try again.");
        }

        var difficultyRank = cefr is "A1" ? 1 : cefr is "A2" or "B1" ? 2 : 3;
        var title = string.IsNullOrWhiteSpace(generated.Title) ? topic : generated.Title.Trim();
        if (title.Length > 200) title = title[..200];

        var description = string.IsNullOrWhiteSpace(generated.Description)
            ? $"AI-crafted listening & recall quest about {topic}."
            : generated.Description.Trim();
        if (description.Length > 600) description = description[..600];

        var topicTag = string.IsNullOrWhiteSpace(generated.TopicTag) ? topic : generated.TopicTag.Trim();
        if (topicTag.Length > 80) topicTag = topicTag[..80];

        var rawSlug = $"ai-{studentId}-{Guid.NewGuid():N}";

        var deck = new PracticeDeck
        {
            Slug = rawSlug.Length <= 100 ? rawSlug : rawSlug[..100],
            Title = title,
            Description = description,
            Category = category,
            CefrLevel = cefr,
            GradeBand = DictationGameScoringHelper.DeriveGradeBand(cefr),
            TopicTag = topicTag,
            EstimatedMinutes = Math.Max(2, (generated.Items.Count + 1) / 2),
            SortOrder = 0,
            Source = "AiGenerated",
            OwnerStudentId = studentId,
            IsPublished = true,
            Items = generated.Items.Select((item, idx) => new PracticeItem
            {
                OrderIndex = idx + 1,
                EnglishText = Truncate(item.EnglishText, 600),
                VietnameseMeaning = Truncate(item.VietnameseMeaning, 600),
                IpaTranscription = TruncateNullable(item.IpaTranscription, 600),
                GrammarNote = TruncateNullable(item.GrammarNote, 600),
                DefaultVoiceName = NeuralVoices[idx % NeuralVoices.Length],
                DifficultyRank = difficultyRank,
                FocusWordsJson = JsonSerializer.Serialize(item.FocusWords ?? [], CamelCaseJson),
                HintsJson = JsonSerializer.Serialize(new
                {
                    wordCount = (item.EnglishText ?? string.Empty).Split(' ', StringSplitOptions.RemoveEmptyEntries).Length
                })
            }).ToList()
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

    private static string NormalizeCategory(string? category)
    {
        return category?.Trim() switch
        {
            "DailyLife" or "Travel" or "Work" or "Academic" or "Pronunciation" => category.Trim(),
            _ => "DailyLife"
        };
    }

    private static string Truncate(string? value, int maxLength)
    {
        if (string.IsNullOrWhiteSpace(value)) return string.Empty;
        var trimmed = value.Trim();
        return trimmed.Length <= maxLength ? trimmed : trimmed[..maxLength];
    }

    private static string? TruncateNullable(string? value, int maxLength)
    {
        if (string.IsNullOrWhiteSpace(value)) return null;
        var trimmed = value.Trim();
        return trimmed.Length <= maxLength ? trimmed : trimmed[..maxLength];
    }
}
