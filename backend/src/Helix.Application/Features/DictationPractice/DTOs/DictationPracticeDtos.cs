using Helix.Application.Common.Responses;

namespace Helix.Application.Features.DictationPractice.DTOs;

public sealed record FocusWordDto(
    string Word,
    string? Ipa = null,
    string? MeaningVi = null);

public sealed record PracticeStageSummaryDto(
    long Id,
    string Slug,
    string Title,
    string Description,
    string Category,
    string CefrLevel,
    string TopicTag,
    int EstimatedMinutes,
    int ItemCount,
    string Source,
    int BestStarsListen,
    int BestAccuracyListen,
    int BestStarsMeaning,
    int BestAccuracyMeaning,
    int AttemptsCount,
    DateTimeOffset? LastPlayedAt,
    int TodayCoinsEarned = 0,
    string GradeBand = "Cap2");

public sealed record PracticeItemDto(
    long Id,
    int OrderIndex,
    string EnglishText,
    string VietnameseMeaning,
    string? IpaTranscription,
    string? GrammarNote,
    string DefaultVoiceName,
    int DifficultyRank,
    IReadOnlyList<FocusWordDto> FocusWords);

public sealed record PracticeStageDetailDto(
    long Id,
    string Slug,
    string Title,
    string Description,
    string Category,
    string CefrLevel,
    string TopicTag,
    int EstimatedMinutes,
    string Source,
    int BestStarsListen,
    int BestAccuracyListen,
    int BestStarsMeaning,
    int BestAccuracyMeaning,
    IReadOnlyList<PracticeItemDto> Items,
    string GradeBand = "Cap2");

public sealed record PlayerGameStatsDto(
    int TotalXp,
    int Level,
    int CurrentLevelXp,
    int NextLevelXp,
    int TotalStars,
    int MaxPossibleStars,
    int BestCombo,
    int StagesCleared,
    int TotalCompletedRuns,
    int DistinctActiveDays,
    IReadOnlyList<string> UnlockedBadges);

public sealed record PracticeStagesFeedResponseDto(
    PlayerGameStatsDto PlayerStats,
    PagedResponse<PracticeStageSummaryDto> Stages);

public sealed record DictationAttemptHistoryItemDto(
    long Id,
    long DeckId,
    string DeckTitle,
    string CefrLevel,
    string GameMode,
    string PlayStyle,
    string BlankStrategy,
    int CorrectItems,
    int TotalItems,
    int AccuracyPercent,
    int ScoreXp,
    int MaxCombo,
    int StarsEarned,
    string RankGrade,
    int DurationSeconds,
    bool IsCompleted,
    DateTimeOffset CompletedAt,
    IReadOnlyList<SubmitDictationItemResultDto>? ItemResults = null);

public sealed record SubmitDictationItemInput(
    long ItemId,
    string? SubmittedText,
    bool UsedHint = false,
    bool UsedSpeedBonus = false);

public sealed record SubmitDictationItemResultDto(
    long ItemId,
    string ExpectedText,
    string SubmittedText,
    bool IsCorrect,
    string VietnameseMeaning,
    string? GrammarNote);

public sealed record SubmitDictationAttemptResultDto(
    long AttemptId,
    long DeckId,
    string GameMode,
    string PlayStyle,
    int TotalItems,
    int CorrectItems,
    int AccuracyPercent,
    int ScoreXp,
    int BaseXp,
    int ComboBonusXp,
    int ClearBonusXp,
    int SpeedBonusXp,
    int MaxCombo,
    int StarsEarned,
    string RankGrade,
    bool IsCompleted,
    bool IsNewBestStars,
    IReadOnlyList<string> NewlyUnlockedBadges,
    IReadOnlyList<SubmitDictationItemResultDto> ItemResults,
    PlayerGameStatsDto UpdatedStats,
    int CoinsEarned = 0);

public sealed record GeneratedDictationItem(
    string EnglishText,
    string VietnameseMeaning,
    string IpaTranscription,
    string GrammarNote,
    IReadOnlyList<FocusWordDto> FocusWords);

public sealed record GeneratedDictationDeckResult(
    string Title,
    string Description,
    string TopicTag,
    IReadOnlyList<GeneratedDictationItem> Items);
