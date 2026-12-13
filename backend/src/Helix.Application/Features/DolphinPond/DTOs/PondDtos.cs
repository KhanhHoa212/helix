namespace Helix.Application.Features.DolphinPond.DTOs;

public sealed record PondEquipmentDto(
    string? Hat,
    string? Glasses,
    string? Neck,
    string? Back,
    string Skin,
    string Background,
    string? Effect,
    IReadOnlyList<string> Decor);

/// <param name="CheckInStreak">The student's current study streak, the same number the overview and the Hub show (the name is kept for the
/// screens that read it).</param>
/// <param name="CheckedInToday">Whether today is already a study day.</param>
public sealed record DolphinDto(
    long Id,
    string Name,
    string Species,
    int WeightGrams,
    string Stage,
    int CoinBalance,
    int CoinsEarnedTotal,
    int CheckInStreak,
    bool CheckedInToday,
    DateTimeOffset AdoptedAt,
    PondEquipmentDto Equipment,
    bool Hungry,
    int DailyBurnGrams,
    int FoodEfficiencyPercent,
    int GrowthLevel = 1,
    int GrowthPercent = 100,
    int UpgradeAttempts = 0,
    int StoredNutritionGrams = 0,
    int FeedingCycle = 0,
    string DietHistory = "",
    DateTimeOffset UpdatedAt = default,
    bool FedToday = false);

public sealed record PondItemDto(
    string Key,
    string Category,
    int Price,
    string Rarity,
    int GrowthGrams,
    bool Owned,
    int OriginalPrice,
    bool Deal,
    string? RequiredStage,
    bool Locked,
    int Quantity = 0,
    string? RequiredSpecies = null);

public sealed record PondCoinEntryDto(
    string SourceType,
    int Amount,
    string? Detail,
    DateTimeOffset CreatedAt);

public sealed record PondLedgerDto(
    IReadOnlyList<PondCoinEntryDto> Items,
    int Page,
    int PageSize,
    int Total);

public sealed record PondStateDto(
    DolphinDto? Dolphin,
    IReadOnlyList<string> Species,
    IReadOnlyList<PondItemDto> Items,
    IReadOnlyList<PondCoinEntryDto> RecentEntries,
    int? Rank,
    int TotalDolphins,
    IReadOnlyList<string> ClaimedRewards,
    int DecorSlots,
    PondUpgradeRule? NextUpgrade = null,
    IReadOnlyList<PondSpeciesProfile>? SpeciesProfiles = null,
    int PendingLoginCoins = 0);

public sealed record PondUpgradeOutcome(bool Success, int FromLevel, int ToLevel, int SuccessPercent);
public sealed record PondUpgradeResultDto(PondUpgradeOutcome Outcome, PondStateDto State);

public sealed record PondClaimResultDto(
    IReadOnlyList<PondCoinEntryDto> Added,
    int TotalAdded,
    PondStateDto State);

public sealed record PondLeaderboardEntryDto(
    int Rank,
    bool IsMe,
    string StudentName,
    string DolphinName,
    string Species,
    int WeightGrams,
    string Stage,
    int CoinsEarnedTotal,
    PondEquipmentDto Equipment,
    int StoredNutritionGrams = 0);

public sealed record PondLeaderboardDto(
    IReadOnlyList<PondLeaderboardEntryDto> Top,
    PondLeaderboardEntryDto? Me,
    int TotalDolphins);
