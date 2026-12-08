using System.Text.Json;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.DictationPractice.Helpers;
using Helix.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace Helix.Infrastructure.Persistence;

internal static class DictationPracticeSeedData
{
    private const string CuratedResourceName = "DictationPractice/CuratedDictationDecks.json";
    private const string PersonalStarterResourceName = "DictationPractice/PersonalStarterDecks.json";

    internal sealed record SeedFocusWord(string Word, string? Ipa, string? MeaningVi);

    internal sealed record SeedSentence(
        int OrderIndex,
        string EnglishText,
        string VietnameseMeaning,
        string? IpaTranscription,
        string? GrammarNote,
        string? DefaultVoiceName,
        int DifficultyRank,
        SeedFocusWord[]? FocusWords);

    private sealed record SeedDeck(
        int Id,
        string Slug,
        string Title,
        string Description,
        string Category,
        string CefrLevel,
        string TopicTag,
        int EstimatedMinutes,
        SeedSentence[]? Items);

    internal sealed record PersonalStarterPack(
        string StudentEmail,
        string Slug,
        string Title,
        string? Description,
        string CefrLevel,
        string? TopicTag,
        SeedSentence[]? Items);

    private static readonly JsonSerializerOptions WebJson = new(JsonSerializerDefaults.Web);

    private static readonly JsonSerializerOptions CamelCaseJson = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase
    };

    private static readonly IReadOnlyDictionary<string, string> LegacySlugAliases =
        new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
        {
            ["daily-life-coffee"] = "a1-morning-coffee-run",
            ["school-life"] = "a1-school-campus-life",
            ["shopping-deals"] = "a2-shopping-market-deals",
            ["travel-airport"] = "a2-airport-hotel-checkin",
            ["tech-coding"] = "b1-tech-digital-world",
            ["sports-fitness"] = "a2-health-sports-energy",
            ["workplace-standup"] = "b1-standup-workplace-updates",
            ["academic-ielts"] = "b2-academic-critical-thinking"
        };

    public static async Task SeedAsync(IApplicationDbContext context, ILogger logger)
    {
        var curatedDecks = LoadEmbeddedJson<SeedDeck>(CuratedResourceName);
        if (curatedDecks.Count == 0)
        {
            logger.LogWarning("Embedded curated dictation resource {Resource} returned 0 decks.", CuratedResourceName);
        }
        else
        {
            await SeedSystemDecksAsync(context, logger, curatedDecks);
        }

        await SeedPersonalStarterDecksAsync(context, logger);
    }

    private static async Task SeedSystemDecksAsync(
        IApplicationDbContext context,
        ILogger logger,
        IReadOnlyList<SeedDeck> curatedDecks)
    {

        var existingSystemDecks = await context.PracticeDecks
            .Include(d => d.Items)
            .Where(d => d.Source == "System")
            .ToListAsync();

        var existingBySlug = existingSystemDecks
            .ToDictionary(d => d.Slug, StringComparer.OrdinalIgnoreCase);

        var addedDecks = 0;
        var expandedItems = 0;

        for (var i = 0; i < curatedDecks.Count; i++)
        {
            var seed = curatedDecks[i];
            var seedItems = seed.Items ?? [];
            if (seedItems.Length == 0) continue;

            PracticeDeck? existingDeck = null;
            if (!existingBySlug.TryGetValue(seed.Slug, out existingDeck) &&
                LegacySlugAliases.TryGetValue(seed.Slug, out var legacySlug))
            {
                existingBySlug.TryGetValue(legacySlug, out existingDeck);
            }

            if (existingDeck is null)
            {
                var deck = new PracticeDeck
                {
                    Slug = Truncate(seed.Slug, 120),
                    Title = Truncate(seed.Title, 200),
                    Description = Truncate(seed.Description, 600),
                    Category = Truncate(seed.Category, 60),
                    CefrLevel = NormalizeCefr(seed.CefrLevel),
                    GradeBand = DictationGameScoringHelper.DeriveGradeBand(NormalizeCefr(seed.CefrLevel)),
                    TopicTag = Truncate(seed.TopicTag, 80),
                    EstimatedMinutes = Math.Max(1, seed.EstimatedMinutes),
                    SortOrder = i + 1,
                    Source = "System",
                    OwnerStudentId = null,
                    IsPublished = true,
                    Items = seedItems
                        .Select((s, idx) => BuildPracticeItem(s, idx + 1))
                        .ToList()
                };

                context.PracticeDecks.Add(deck);
                addedDecks++;
                continue;
            }

            // Expand legacy starter decks cleanly without removing existing PracticeItems
            if (existingDeck.Items.Count < seedItems.Length)
            {
                var existingTexts = existingDeck.Items
                    .Select(x => x.EnglishText.Trim())
                    .ToHashSet(StringComparer.OrdinalIgnoreCase);

                var nextOrder = existingDeck.Items.Count > 0
                    ? existingDeck.Items.Max(x => x.OrderIndex) + 1
                    : 1;

                foreach (var s in seedItems)
                {
                    var text = Truncate(s.EnglishText, 600);
                    if (string.IsNullOrWhiteSpace(text) || existingTexts.Contains(text))
                    {
                        continue;
                    }

                    existingTexts.Add(text);
                    existingDeck.Items.Add(BuildPracticeItem(s, nextOrder++));
                    expandedItems++;
                }

                existingDeck.EstimatedMinutes = Math.Max(existingDeck.EstimatedMinutes, seed.EstimatedMinutes);
                existingDeck.GradeBand = DictationGameScoringHelper.DeriveGradeBand(existingDeck.CefrLevel);
                existingDeck.SortOrder = i + 1;
            }
        }

        if (addedDecks == 0 && expandedItems == 0) return;

        await context.SaveChangesAsync();
        logger.LogInformation(
            "Seeded {AddedDecks} curated dictation decks and appended {ExpandedItems} items to existing starter decks.",
            addedDecks,
            expandedItems);
    }

    /// <summary>
    /// Seeds ready-to-play personal custom decks for existing student accounts idempotently
    /// so learners can try personal packs immediately alongside creating their own.
    /// </summary>
    internal static async Task<int> SeedPersonalStarterDecksAsync(
        IApplicationDbContext context,
        ILogger logger,
        IReadOnlyList<PersonalStarterPack>? packsOverride = null,
        CancellationToken cancellationToken = default)
    {
        var packs = packsOverride ?? LoadEmbeddedJson<PersonalStarterPack>(PersonalStarterResourceName);
        if (packs.Count == 0) return 0;

        var targetEmails = packs
            .Select(p => p.StudentEmail.Trim().ToLowerInvariant())
            .Where(e => !string.IsNullOrWhiteSpace(e))
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .ToList();
        if (targetEmails.Count == 0) return 0;

        var studentsByEmail = await context.Users
            .AsNoTracking()
            .Where(u => targetEmails.Contains(u.Email.ToLower()))
            .Select(u => new { u.Id, Email = u.Email.ToLower() })
            .ToDictionaryAsync(u => u.Email, u => u.Id, StringComparer.OrdinalIgnoreCase, cancellationToken);

        if (studentsByEmail.Count == 0) return 0;

        var targetStudentIds = studentsByEmail.Values.Distinct().ToList();
        var existingOwnedKeys = (await context.PracticeDecks
            .AsNoTracking()
            .Where(d => d.OwnerStudentId.HasValue && targetStudentIds.Contains(d.OwnerStudentId.Value))
            .Select(d => new { OwnerId = d.OwnerStudentId!.Value, d.Slug })
            .ToListAsync(cancellationToken))
            .Select(x => $"{x.OwnerId}::{x.Slug.ToLowerInvariant()}")
            .ToHashSet(StringComparer.OrdinalIgnoreCase);

        var addedPersonal = 0;

        foreach (var pack in packs)
        {
            var emailKey = pack.StudentEmail.Trim().ToLowerInvariant();
            if (!studentsByEmail.TryGetValue(emailKey, out var studentId)) continue;

            var slug = Truncate(pack.Slug, 120);
            var items = pack.Items ?? [];
            if (string.IsNullOrWhiteSpace(slug) || items.Length == 0) continue;

            var compositeKey = $"{studentId}::{slug.ToLowerInvariant()}";
            if (!existingOwnedKeys.Add(compositeKey)) continue;

            var deck = new PracticeDeck
            {
                Slug = slug,
                Title = Truncate(pack.Title, 200),
                Description = string.IsNullOrWhiteSpace(pack.Description)
                    ? $"Personal grammar & vocabulary deck ({items.Length} items)."
                    : Truncate(pack.Description, 600),
                Category = "CustomGrammar",
                CefrLevel = NormalizeCefr(pack.CefrLevel),
                GradeBand = DictationGameScoringHelper.DeriveGradeBand(NormalizeCefr(pack.CefrLevel)),
                TopicTag = string.IsNullOrWhiteSpace(pack.TopicTag) ? "Custom" : Truncate(pack.TopicTag, 80),
                EstimatedMinutes = Math.Max(1, (int)Math.Ceiling(items.Length * 0.7)),
                SortOrder = 0,
                Source = "AiGenerated",
                OwnerStudentId = studentId,
                IsPublished = true,
                Items = items.Select((s, idx) => BuildPracticeItem(s, idx + 1)).ToList()
            };

            context.PracticeDecks.Add(deck);
            addedPersonal++;
        }

        if (addedPersonal == 0) return 0;

        await context.SaveChangesAsync(cancellationToken);
        logger.LogInformation("Seeded {AddedPersonal} personal starter dictation decks.", addedPersonal);
        return addedPersonal;
    }

    private static PracticeItem BuildPracticeItem(SeedSentence s, int orderIndex)
    {
        var englishText = Truncate(s.EnglishText, 600);
        var focusWords = (s.FocusWords ?? [])
            .Select(f => new SeedFocusWord(
                Truncate(f.Word, 80),
                string.IsNullOrWhiteSpace(f.Ipa) ? null : Truncate(f.Ipa, 120),
                string.IsNullOrWhiteSpace(f.MeaningVi) ? null : Truncate(f.MeaningVi, 200)))
            .Where(f => !string.IsNullOrWhiteSpace(f.Word))
            .ToArray();

        return new PracticeItem
        {
            OrderIndex = orderIndex,
            EnglishText = englishText,
            VietnameseMeaning = Truncate(s.VietnameseMeaning, 600),
            IpaTranscription = string.IsNullOrWhiteSpace(s.IpaTranscription) ? null : Truncate(s.IpaTranscription, 600),
            GrammarNote = string.IsNullOrWhiteSpace(s.GrammarNote) ? null : Truncate(s.GrammarNote, 600),
            DefaultVoiceName = string.IsNullOrWhiteSpace(s.DefaultVoiceName)
                ? "en-US-JennyNeural"
                : Truncate(s.DefaultVoiceName, 80),
            DifficultyRank = Math.Clamp(s.DifficultyRank, 1, 3),
            FocusWordsJson = JsonSerializer.Serialize(focusWords, CamelCaseJson),
            HintsJson = JsonSerializer.Serialize(new
            {
                wordCount = englishText.Split(' ', StringSplitOptions.RemoveEmptyEntries).Length
            })
        };
    }

    private static IReadOnlyList<T> LoadEmbeddedJson<T>(string resourceName)
    {
        var assembly = typeof(DictationPracticeSeedData).Assembly;
        using var stream = assembly.GetManifestResourceStream(resourceName);
        if (stream is null) return [];

        return JsonSerializer.Deserialize<List<T>>(stream, WebJson) ?? [];
    }

    private static string NormalizeCefr(string? cefr) => cefr?.Trim().ToUpperInvariant() switch
    {
        "A1" or "A2" or "B1" or "B2" or "C1" or "C2" => cefr.Trim().ToUpperInvariant(),
        _ => "A2"
    };

    private static string Truncate(string? value, int maxLength)
    {
        if (string.IsNullOrWhiteSpace(value)) return string.Empty;
        var trimmed = value.Trim();
        return trimmed.Length <= maxLength ? trimmed : trimmed[..maxLength];
    }
}
