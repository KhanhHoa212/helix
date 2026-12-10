using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using Helix.Application.Features.DictationPractice.DTOs;
using Helix.Domain.Entities;

namespace Helix.Application.Features.DictationPractice.Helpers;

public static partial class DictationGameScoringHelper
{
    public const int XpPerLevel = 250;

    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNameCaseInsensitive = true
    };

    private static readonly IReadOnlyDictionary<string, string> ContractionExpansions =
        new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
        {
            ["i'm"] = "i am",
            ["i've"] = "i have",
            ["i'll"] = "i will",
            ["i'd"] = "i would",
            ["you're"] = "you are",
            ["you've"] = "you have",
            ["you'll"] = "you will",
            ["you'd"] = "you would",
            ["he's"] = "he is",
            ["she's"] = "she is",
            ["it's"] = "it is",
            ["we're"] = "we are",
            ["we've"] = "we have",
            ["we'll"] = "we will",
            ["they're"] = "they are",
            ["they've"] = "they have",
            ["they'll"] = "they will",
            ["that's"] = "that is",
            ["there's"] = "there is",
            ["what's"] = "what is",
            ["who's"] = "who is",
            ["let's"] = "let us",
            ["don't"] = "do not",
            ["doesn't"] = "does not",
            ["didn't"] = "did not",
            ["can't"] = "cannot",
            ["won't"] = "will not",
            ["wouldn't"] = "would not",
            ["couldn't"] = "could not",
            ["shouldn't"] = "should not",
            ["isn't"] = "is not",
            ["aren't"] = "are not",
            ["wasn't"] = "was not",
            ["weren't"] = "were not",
            ["haven't"] = "have not",
            ["hasn't"] = "has not",
            ["hadn't"] = "had not"
        };

    [GeneratedRegex(@"\s+")]
    private static partial Regex MultiWhitespaceRegex();

    [GeneratedRegex(@"[^\p{L}\p{N}'\s]")]
    private static partial Regex NonWordPunctuationRegex();

    public static IReadOnlyList<FocusWordDto> ParseFocusWords(string? focusWordsJson)
    {
        if (string.IsNullOrWhiteSpace(focusWordsJson)) return [];

        try
        {
            var parsed = JsonSerializer.Deserialize<List<FocusWordDto>>(focusWordsJson, JsonOptions);
            return parsed ?? [];
        }
        catch (JsonException)
        {
            return [];
        }
    }

    public static string NormalizeForComparison(string? input, bool expandContractions)
    {
        if (string.IsNullOrWhiteSpace(input)) return string.Empty;

        var unified = input
            .Replace('\u2019', '\'')
            .Replace('\u2018', '\'')
            .Replace('\u201C', '"')
            .Replace('\u201D', '"')
            .Replace('-', ' ')
            .ToLowerInvariant();

        var cleaned = NonWordPunctuationRegex().Replace(unified, " ");
        var tokens = MultiWhitespaceRegex()
            .Replace(cleaned, " ")
            .Trim()
            .Split(' ', StringSplitOptions.RemoveEmptyEntries);

        if (tokens.Length == 0) return string.Empty;

        var sb = new StringBuilder();
        foreach (var rawToken in tokens)
        {
            var token = rawToken.Trim('\'');
            if (expandContractions && ContractionExpansions.TryGetValue(token, out var expanded))
            {
                AppendToken(sb, expanded);
                continue;
            }

            AppendToken(sb, token.Replace("'", string.Empty));
        }

        return sb.ToString();
    }

    private static void AppendToken(StringBuilder sb, string text)
    {
        if (string.IsNullOrEmpty(text)) return;
        if (sb.Length > 0) sb.Append(' ');
        sb.Append(text);
    }

    public static bool IsSentenceMatch(string expectedText, string? submittedText)
    {
        if (string.IsNullOrWhiteSpace(submittedText)) return false;

        var exactExpected = NormalizeForComparison(expectedText, expandContractions: false);
        var exactSubmitted = NormalizeForComparison(submittedText, expandContractions: false);
        if (string.Equals(exactExpected, exactSubmitted, StringComparison.Ordinal))
        {
            return true;
        }

        var expandedExpected = NormalizeForComparison(expectedText, expandContractions: true);
        var expandedSubmitted = NormalizeForComparison(submittedText, expandContractions: true);
        return string.Equals(expandedExpected, expandedSubmitted, StringComparison.Ordinal);
    }

    public static (int StarsEarned, string RankGrade) ComputeStarsAndRank(int accuracyPercent, bool isCompleted)
    {
        if (!isCompleted || accuracyPercent < 60) return (0, "C");
        if (accuracyPercent >= 95) return (3, "S");
        if (accuracyPercent >= 80) return (2, "A");
        return (1, "B");
    }

    public static PlayerGameStatsDto ComputePlayerStats(
        IReadOnlyList<DictationGameAttempt> attempts,
        IReadOnlyDictionary<long, string> deckSourcesById,
        int publishedDeckCount)
    {
        var totalXp = attempts.Sum(a => a.ScoreXp);
        var level = (totalXp / XpPerLevel) + 1;
        var currentLevelXp = totalXp % XpPerLevel;

        var bestStarsByDeckAndMode = attempts
            .GroupBy(a => (a.DeckId, a.GameMode))
            .ToDictionary(g => g.Key, g => g.Max(x => x.StarsEarned));

        var totalStars = bestStarsByDeckAndMode.Values.Sum();
        var maxPossibleStars = Math.Max(publishedDeckCount, bestStarsByDeckAndMode.Select(k => k.Key.DeckId).Distinct().Count()) * 6;
        var bestCombo = attempts.Count > 0 ? attempts.Max(a => a.MaxCombo) : 0;

        var completedAttempts = attempts.Where(a => a.IsCompleted && a.StarsEarned > 0).ToList();
        var stagesCleared = completedAttempts.Select(a => a.DeckId).Distinct().Count();
        var distinctActiveDays = attempts
            .Select(a => a.CompletedAt.UtcDateTime.Date)
            .Distinct()
            .Count();

        var badges = ComputeBadges(attempts, completedAttempts, bestStarsByDeckAndMode, deckSourcesById, bestCombo, distinctActiveDays);

        return new PlayerGameStatsDto(
            TotalXp: totalXp,
            Level: level,
            CurrentLevelXp: currentLevelXp,
            NextLevelXp: XpPerLevel,
            TotalStars: totalStars,
            MaxPossibleStars: maxPossibleStars,
            BestCombo: bestCombo,
            StagesCleared: stagesCleared,
            TotalCompletedRuns: completedAttempts.Count,
            DistinctActiveDays: distinctActiveDays,
            UnlockedBadges: badges);
    }

    private static IReadOnlyList<string> ComputeBadges(
        IReadOnlyList<DictationGameAttempt> attempts,
        IReadOnlyList<DictationGameAttempt> completedAttempts,
        IReadOnlyDictionary<(long DeckId, string GameMode), int> bestStarsByDeckAndMode,
        IReadOnlyDictionary<long, string> deckSourcesById,
        int bestCombo,
        int distinctActiveDays)
    {
        var unlocked = new List<string>();

        if (completedAttempts.Count >= 1) unlocked.Add("first_quest");
        if (attempts.Any(a => a.IsCompleted && a.StarsEarned == 3)) unlocked.Add("perfectionist");
        if (bestCombo >= 5) unlocked.Add("combo_master");

        var clearedModesPerDeck = bestStarsByDeckAndMode
            .Where(kv => kv.Value > 0)
            .GroupBy(kv => kv.Key.DeckId)
            .Any(g => g.Select(x => x.Key.GameMode).Distinct().Count() >= 2);
        if (clearedModesPerDeck) unlocked.Add("bilingual_master");

        if (distinctActiveDays >= 3) unlocked.Add("streak_runner");

        var completedAiDeck = completedAttempts.Any(a =>
            deckSourcesById.TryGetValue(a.DeckId, out var src) &&
            string.Equals(src, "AiGenerated", StringComparison.OrdinalIgnoreCase));
        if (completedAiDeck) unlocked.Add("ai_explorer");

        return unlocked;
    }

    public static string DeriveGradeBand(string? cefrLevel) => cefrLevel?.Trim().ToUpperInvariant() switch
    {
        "A1" => "Cap1",
        "A2" => "Cap2",
        _ => "Cap3"
    };

    public static string? NormalizeGradeBandFilter(string? rawGradeBand) => rawGradeBand?.Trim().ToUpperInvariant() switch
    {
        "CAP1" => "Cap1",
        "CAP2" => "Cap2",
        "CAP3" => "Cap3",
        _ => null
    };
}
