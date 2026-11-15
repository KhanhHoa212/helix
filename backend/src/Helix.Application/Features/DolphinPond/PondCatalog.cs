namespace Helix.Application.Features.DolphinPond;

public enum PondItemCategory
{
    Hat,
    Glasses,
    Neck,
    Back,
    Skin,
    Background,
    Effect,
    Decor,
    Food,
    Material,
}

/// <param name="GrowthGrams">Base food nutrition before weight-based efficiency and the species' feeding rhythm.</param>
/// <param name="RequiredStage">Stage the dolphin must reach before the item can be bought.</param>
public sealed record PondItem(
    string Key,
    PondItemCategory Category,
    int Price,
    string Rarity,
    int GrowthGrams = 0,
    string? RequiredStage = null,
    string? RequiredSpecies = null);

/// <summary>Items that pay a one-time bonus once the student owns all of them.</summary>
public sealed record PondSet(string Key, string[] Items, int Reward);

public sealed record PondReward(string SourceKey, string SourceType, int Amount, string? Detail);

/// <summary>A learning activity the student finished, before it is turned into coins.</summary>
public sealed record PondActivity(string SourceKey, string SourceType, int Amount, string? Detail);

/// <summary>Species, items, prices and coin rules for the dolphin pond. The client only renders them.</summary>
public static partial class PondCatalog
{
    public const int StartWeightGrams = 5_000;
    /// <summary>
    /// Daily login coins for each day of a repeating 7-day streak week. Day 7 also opens the
    /// weekly chest. A long streak pays about 215 coins a week instead of growing forever.
    /// </summary>
    public static readonly IReadOnlyList<int> CheckInWeek = [15, 20, 25, 30, 35, 40, 50];
    public const int CheckInWeekLength = 7;
    /// <summary>Paid instead of a skin once every weekly-chest A-rank skin is owned.</summary>
    public const int WeeklyChestFallbackCoins = 100;
    /// <summary>A-rank skins the weekly chest gives, in order; the dolphin's own species skin is added after these.</summary>
    public static readonly IReadOnlyList<string> WeeklyChestSkins = ["sunset", "mint", "lavender"];

    /// <summary>Day 1 to 7 of the current streak week.</summary>
    public static int StreakWeekDay(int streak) => (Math.Max(1, streak) - 1) % CheckInWeekLength + 1;

    public static bool IsChestDay(int streak) => streak > 0 && streak % CheckInWeekLength == 0;

    /// <summary>Next A-rank skin the weekly chest can give this dolphin, or null when it owns them all.</summary>
    public static string? NextChestSkin(Helix.Domain.Entities.StudentDolphin dolphin, ISet<string> owned)
    {
        var speciesSkin = Items.FirstOrDefault(i => i.Category == PondItemCategory.Skin && i.Rarity == "rare" &&
                                                    i.RequiredSpecies == dolphin.Species)?.Key;
        var pool = speciesSkin is null ? WeeklyChestSkins : WeeklyChestSkins.Append(speciesSkin);
        return pool.FirstOrDefault(key => !owned.Contains(key) && Find(key) is { } item && CanUse(item, dolphin));
    }
    public const int PracticeCompletion = 50;
    public const int PracticePerTurn = 10;
    public const int PracticeMinimumTurns = 3;

    /// <summary>Share of the weight above the starting weight burned each Vietnam day.</summary>
    /// <summary>Share of the gained weight lost on a day the student visited but did not feed.</summary>
    public const int UnfedDayPercent = 1;
    /// <summary>Share of the gained weight lost on a day the student did not visit at all.</summary>
    public const int AbsentDayPercent = 2;

    /// <summary>Weight at which food gives half of its listed growth.</summary>
    public const int HalfEfficiencyGrams = 40_000;

    public const int DealCount = 3;
    public const int DealPercentOff = 30;

    public static readonly string[] Species =
        ["bottlenose", "irrawaddy", "pink", "spinner", "hector", "orca"];

    public static readonly string[] Stages = ["baby", "juvenile", "adult", "legend", "ancient"];

    public static readonly string[] FreeItems = ["ocean", "lagoon"];

    public static readonly IReadOnlyList<PondItem> Items =
    [
        new("sailor_cap", PondItemCategory.Hat, 80, "common"),
        new("beanie", PondItemCategory.Hat, 90, "common"),
        new("straw_hat", PondItemCategory.Hat, 100, "common"),
        new("bunny_ears", PondItemCategory.Hat, 180, "rare"),
        new("chef_hat", PondItemCategory.Hat, 200, "rare"),
        new("flower_crown", PondItemCategory.Hat, 220, "rare"),
        new("grad_cap", PondItemCategory.Hat, 260, "rare"),
        new("viking_helmet", PondItemCategory.Hat, 380, "epic", RequiredStage: "juvenile"),
        new("wizard_hat", PondItemCategory.Hat, 420, "epic", RequiredStage: "juvenile"),
        new("crown", PondItemCategory.Hat, 1_200, "legendary", RequiredStage: "legend"),

        new("round_glasses", PondItemCategory.Glasses, 70, "common"),
        new("swim_goggles", PondItemCategory.Glasses, 90, "common"),
        new("sunglasses", PondItemCategory.Glasses, 160, "rare"),
        new("heart_glasses", PondItemCategory.Glasses, 200, "rare"),
        new("star_glasses", PondItemCategory.Glasses, 320, "epic", RequiredStage: "juvenile"),
        new("monocle", PondItemCategory.Glasses, 360, "epic", RequiredStage: "juvenile"),

        new("bow_tie", PondItemCategory.Neck, 70, "common"),
        new("bandana", PondItemCategory.Neck, 80, "common"),
        new("scarf", PondItemCategory.Neck, 100, "common"),
        new("medal", PondItemCategory.Neck, 340, "epic", RequiredStage: "juvenile"),
        new("pearl_necklace", PondItemCategory.Neck, 800, "legendary", RequiredStage: "adult"),

        new("float_ring", PondItemCategory.Back, 120, "common"),
        new("backpack", PondItemCategory.Back, 200, "rare"),
        new("life_vest", PondItemCategory.Back, 220, "rare"),
        new("hero_cape", PondItemCategory.Back, 420, "epic", RequiredStage: "juvenile"),
        new("angel_wings", PondItemCategory.Back, 900, "legendary", RequiredStage: "adult"),
        new("rocket", PondItemCategory.Back, 1_000, "legendary", RequiredStage: "adult"),

        new("ocean", PondItemCategory.Skin, 0, "common"),
        new("sunset", PondItemCategory.Skin, 250, "rare"),
        new("mint", PondItemCategory.Skin, 250, "rare"),
        new("lavender", PondItemCategory.Skin, 250, "rare"),
        new("ice_crystal", PondItemCategory.Skin, 600, "epic", RequiredStage: "juvenile"),
        new("lava", PondItemCategory.Skin, 600, "epic", RequiredStage: "juvenile"),
        new("golden", PondItemCategory.Skin, 1_200, "legendary", RequiredStage: "adult"),
        new("galaxy", PondItemCategory.Skin, 1_300, "legendary", RequiredStage: "adult"),
        new("lotus", PondItemCategory.Skin, 1_300, "legendary", RequiredStage: "adult"),
        new("mecha", PondItemCategory.Skin, 1_400, "legendary", RequiredStage: "adult"),
        new("thunder_god", PondItemCategory.Skin, 2_400, "mythic", RequiredStage: "adult"),
        new("dragon_king", PondItemCategory.Skin, 2_600, "mythic", RequiredStage: "adult"),

        new("lagoon", PondItemCategory.Background, 0, "common"),
        new("coral_reef", PondItemCategory.Background, 200, "rare"),
        new("sunset_beach", PondItemCategory.Background, 220, "rare"),
        new("deep_sea", PondItemCategory.Background, 240, "rare"),
        new("arctic", PondItemCategory.Background, 340, "epic", RequiredStage: "juvenile"),
        new("ha_long_bay", PondItemCategory.Background, 380, "epic", RequiredStage: "juvenile"),
        new("aurora", PondItemCategory.Background, 900, "legendary", RequiredStage: "adult"),

        new("bubble_trail", PondItemCategory.Effect, 150, "common"),
        new("heart_trail", PondItemCategory.Effect, 280, "rare"),
        new("star_trail", PondItemCategory.Effect, 420, "epic", RequiredStage: "juvenile"),
        new("lotus_trail", PondItemCategory.Effect, 480, "epic", RequiredStage: "juvenile"),
        new("rainbow_trail", PondItemCategory.Effect, 1_100, "legendary", RequiredStage: "adult"),

        new("seagrass", PondItemCategory.Decor, 60, "common"),
        new("bubble_stone", PondItemCategory.Decor, 80, "common"),
        new("crab", PondItemCategory.Decor, 120, "common"),
        new("kelp", PondItemCategory.Decor, 140, "rare"),
        new("red_coral", PondItemCategory.Decor, 160, "rare"),
        new("anemone", PondItemCategory.Decor, 180, "rare"),
        new("stone_arch", PondItemCategory.Decor, 200, "rare"),
        new("clownfish", PondItemCategory.Decor, 220, "rare"),
        new("seahorse", PondItemCategory.Decor, 240, "rare"),
        new("giant_clam", PondItemCategory.Decor, 320, "epic", RequiredStage: "juvenile"),
        new("treasure_chest", PondItemCategory.Decor, 380, "epic", RequiredStage: "juvenile"),
        new("jellyfish", PondItemCategory.Decor, 420, "epic", RequiredStage: "juvenile"),
        new("castle", PondItemCategory.Decor, 420, "epic", RequiredStage: "juvenile"),
        new("sea_turtle", PondItemCategory.Decor, 480, "epic", RequiredStage: "juvenile"),
        new("octopus", PondItemCategory.Decor, 850, "legendary", RequiredStage: "adult"),
        new("sunken_ship", PondItemCategory.Decor, 900, "legendary", RequiredStage: "adult"),
        new("manta_ray", PondItemCategory.Decor, 2_200, "mythic", RequiredStage: "adult"),

        new("fish_snack", PondItemCategory.Food, 10, "common", 500),
        new("shrimp", PondItemCategory.Food, 25, "common", 1_300),
        new("squid", PondItemCategory.Food, 45, "rare", 2_500),
        new("golden_fish", PondItemCategory.Food, 90, "epic", 5_500),
        new("sea_pearl", PondItemCategory.Material, 35, "common"),
        new("reef_crystal", PondItemCategory.Material, 80, "rare"),
        new("ocean_core", PondItemCategory.Material, 180, "epic"),

        new("tidal_blue", PondItemCategory.Skin, 350, "rare", RequiredSpecies: "bottlenose"),
        new("river_jade", PondItemCategory.Skin, 350, "rare", RequiredSpecies: "irrawaddy"),
        new("rose_quartz", PondItemCategory.Skin, 350, "rare", RequiredSpecies: "pink"),
        new("comet_blue", PondItemCategory.Skin, 350, "rare", RequiredSpecies: "spinner"),
        new("silver_current", PondItemCategory.Skin, 350, "rare", RequiredSpecies: "hector"),
        new("polar_night", PondItemCategory.Skin, 350, "rare", RequiredSpecies: "orca"),
        new("tidal_crest", PondItemCategory.Hat, 180, "rare", RequiredSpecies: "bottlenose"),
        new("river_blossom", PondItemCategory.Hat, 180, "rare", RequiredSpecies: "irrawaddy"),
        new("rose_crown", PondItemCategory.Hat, 180, "rare", RequiredSpecies: "pink"),
        new("comet_crest", PondItemCategory.Hat, 180, "rare", RequiredSpecies: "spinner"),
        new("silver_crest", PondItemCategory.Hat, 180, "rare", RequiredSpecies: "hector"),
        new("polar_crown", PondItemCategory.Hat, 180, "rare", RequiredSpecies: "orca"),
    ];

    public static readonly IReadOnlyList<PondSet> Sets =
    [
        new("little_sailor", ["sailor_cap", "float_ring", "life_vest"], 150),
        new("scholar", ["grad_cap", "round_glasses", "backpack"], 200),
        new("coral_garden", ["red_coral", "anemone", "clownfish"], 250),
        new("sea_wizard", ["wizard_hat", "star_glasses", "hero_cape"], 400),
        new("treasure_hunter", ["treasure_chest", "giant_clam", "sunken_ship"], 600),
        new("royal", ["crown", "pearl_necklace", "golden"], 1_000),
        new("deep_legends", ["octopus", "manta_ray", "jellyfish"], 1_200),
        new("mythic_pair", ["dragon_king", "thunder_god"], 1_500),
    ];

    /// <summary>One-time coins for growing up.</summary>
    public static readonly IReadOnlyDictionary<string, int> StageMilestones =
        new Dictionary<string, int> { ["juvenile"] = 100, ["adult"] = 300, ["legend"] = 800, ["ancient"] = 2000 };

    /// <summary>One-time coins for daily check-in streaks.</summary>
    public static readonly IReadOnlyDictionary<int, int> StreakMilestones =
        new Dictionary<int, int> { [3] = 50, [7] = 150, [14] = 300, [30] = 800 };

    /// <summary>
    /// How many decorations and companions the pond can show. Every owned decor
    /// item may be placed at once, so the cap equals the decor catalog size.
    /// </summary>
    public static int DecorSlots(string stage) =>
        Items.Count(item => item.Category == PondItemCategory.Decor);

    /// <summary>
    /// Bonuses earned by collecting full sets, growing up and keeping a streak.
    /// Keys are stable, so each bonus is paid once even if weight later drops.
    /// </summary>
    public static IReadOnlyList<PondActivity> CollectionActivities(
        IReadOnlySet<string> owned, int weightGrams, int streak, string? unlockedStage = null)
    {
        var activities = new List<PondActivity>();
        foreach (var set in Sets.Where(set => set.Items.All(owned.Contains)))
            activities.Add(new PondActivity($"set:{set.Key}", "set", set.Reward, set.Key));

        var stageIndex = Array.IndexOf(Stages, unlockedStage ?? StageFor(weightGrams));
        foreach (var (stage, reward) in StageMilestones.Where(m => Array.IndexOf(Stages, m.Key) <= stageIndex))
            activities.Add(new PondActivity($"milestone:stage:{stage}", "milestone", reward, stage));

        foreach (var (days, reward) in StreakMilestones.Where(m => m.Key <= streak))
            activities.Add(new PondActivity(
                FormattableString.Invariant($"milestone:streak:{days}"), "milestone", reward,
                FormattableString.Invariant($"streak:{days}")));

        return activities;
    }

    public static IReadOnlyList<string> ParseDecor(string? layout) =>
        string.IsNullOrWhiteSpace(layout) ? [] : layout.Split(',', StringSplitOptions.RemoveEmptyEntries);

    /// <summary>How many of one food the locker holds.</summary>
    public const int MaxFoodStack = 99;

    public static PondItem? Find(string? key) =>
        key is null ? null : Items.FirstOrDefault(i => i.Key == key);

    public static bool IsSpecies(string? species) => species is not null && Species.Contains(species);

    /// <summary>Stage names the client shows; weight decides the stage.</summary>
    public static string StageFor(int weightGrams) => weightGrams switch
    {
        < 20_000 => "baby",
        < 60_000 => "juvenile",
        < 150_000 => "adult",
        _ => "legend",
    };

    public static bool MeetsStage(int weightGrams, string? requiredStage) =>
        requiredStage is null ||
        Array.IndexOf(Stages, StageFor(weightGrams)) >= Array.IndexOf(Stages, requiredStage);

    /// <summary>
    /// Gentle daily upkeep. A day with a visit and a meal costs nothing; a visit without a
    /// meal costs <see cref="UnfedDayPercent"/>% of the gained weight; a day away costs
    /// <see cref="AbsentDayPercent"/>%. Every visit (daily login) and every meal settles the
    /// dolphin, so the day it was last settled was a visit day and the days after it were
    /// away days. Weight never drops below the starting weight.
    /// </summary>
    public static int SettleWeight(int weightGrams, DateOnly settledOn, DateOnly? lastFedOn, DateOnly today)
    {
        var days = today.DayNumber - settledOn.DayNumber;
        if (days <= 0 || weightGrams <= StartWeightGrams) return Math.Max(weightGrams, StartWeightGrams);
        var kept = SettledDayKeep(settledOn, lastFedOn) * Math.Pow(AbsentKeep, Math.Min(days - 1, 3_650));
        return StartWeightGrams + (int)Math.Round((weightGrams - StartWeightGrams) * kept, MidpointRounding.AwayFromZero);
    }

    private const double AbsentKeep = 1 - AbsentDayPercent / 100d;

    /// <summary>What the last settled (visited) day keeps: everything if the dolphin was fed that day.</summary>
    public static double SettledDayKeep(DateOnly settledOn, DateOnly? lastFedOn) =>
        lastFedOn == settledOn ? 1 : 1 - UnfedDayPercent / 100d;

    /// <summary>Grams the dolphin will lose by tomorrow if the student does nothing more today.</summary>
    public static int DailyBurnGrams(int weightGrams, bool fedToday) =>
        fedToday ? 0 : (int)Math.Round(Math.Max(weightGrams - StartWeightGrams, 0) * UnfedDayPercent / 100d, MidpointRounding.AwayFromZero);

    /// <summary>Food helps less as the dolphin gets bigger: half as much at <see cref="HalfEfficiencyGrams"/>.</summary>
    public static int FoodEfficiencyPercent(int weightGrams) =>
        (int)Math.Round(100d * HalfEfficiencyGrams / (HalfEfficiencyGrams + (double)weightGrams), MidpointRounding.AwayFromZero);

    public static int FoodGrowth(int baseGrams, int weightGrams) =>
        (int)Math.Round((double)baseGrams * HalfEfficiencyGrams / (HalfEfficiencyGrams + (double)weightGrams), MidpointRounding.AwayFromZero);

    /// <summary>A dolphin that has not eaten today or yesterday looks hungry.</summary>
    public static bool IsHungry(DateOnly? lastFedOn, DateOnly today) =>
        lastFedOn is null || lastFedOn.Value.DayNumber < today.DayNumber - 1;

    /// <summary>Items on sale today, the same for every student. The client never decides prices.</summary>
    public static IReadOnlySet<string> DailyDeals(DateOnly today)
    {
        var eligible = Items.Where(i => i.Price > 0 && i.Category is not (PondItemCategory.Food or PondItemCategory.Material) && i.RequiredSpecies is null).ToList();
        var picked = new HashSet<string>(StringComparer.Ordinal);
        for (var k = 0L; picked.Count < Math.Min(DealCount, eligible.Count); k++)
            picked.Add(eligible[(int)(((long)today.DayNumber * 7_919 + k * 104_729) % eligible.Count)].Key);
        return picked;
    }

    public static int PriceOn(PondItem item, IReadOnlySet<string> deals) =>
        deals.Contains(item.Key) ? item.Price * (100 - DealPercentOff) / 100 : item.Price;

    /// <summary>
    /// Coins for today's first visit, by the day of the 7-day streak week.
    /// Missing a day starts the week again from day 1.
    /// Returns null when the student has already checked in today.
    /// </summary>
    public static (PondReward Reward, int Streak)? CheckIn(DateOnly today, DateOnly? lastCheckIn, int streak)
    {
        if (lastCheckIn == today) return null;
        var nextStreak = lastCheckIn == today.AddDays(-1) ? streak + 1 : 1;
        var amount = CheckInWeek[StreakWeekDay(nextStreak) - 1];
        var key = FormattableString.Invariant($"checkin:{today:yyyy-MM-dd}");
        return (new PondReward(key, "checkin", amount, FormattableString.Invariant($"{nextStreak}")), nextStreak);
    }

    /// <summary>Reward actual, distinct exchanges, never elapsed time or client-supplied scores.</summary>
    public static int PracticeCoins(IEnumerable<Helix.Domain.Entities.AiPracticeTurn> turns)
    {
        var validTurns = turns.Where(t => t.Role == "user" &&
                !string.IsNullOrWhiteSpace(t.FeedbackJson) &&
                !t.Content.Contains("[No speech detected]", StringComparison.OrdinalIgnoreCase))
            .Select(t => string.Join(' ', new string(t.Content.ToLowerInvariant()
                    .Select(c => char.IsLetterOrDigit(c) || char.IsWhiteSpace(c) ? c : ' ').ToArray())
                .Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries)))
            .Where(text => text.Split(' ').Length >= 3)
            .Distinct(StringComparer.Ordinal).Count();
        return validTurns < PracticeMinimumTurns ? 0 : checked(PracticeCompletion + validTurns * PracticePerTurn);
    }

    /// <summary>Keeps only activities that have not been paid yet.</summary>
    public static IReadOnlyList<PondReward> Unpaid(IEnumerable<PondActivity> activities, IEnumerable<string> paidKeys)
    {
        var paid = paidKeys.ToHashSet(StringComparer.Ordinal);
        return activities
            .Where(a => a.Amount > 0 && paid.Add(a.SourceKey))
            .Select(a => new PondReward(a.SourceKey, a.SourceType, a.Amount, a.Detail))
            .ToList();
    }

    /// <summary>Vietnam calendar date, which decides when a new check-in day starts.</summary>
    public static DateOnly VietnamDate(DateTime utcNow) => DateOnly.FromDateTime(utcNow.AddHours(7));

    /// <summary>"Nguyễn Văn An" becomes "An N." so the leaderboard does not list full names.</summary>
    public static string ShortName(string fullName)
    {
        var parts = fullName.Split(' ', StringSplitOptions.RemoveEmptyEntries);
        if (parts.Length == 0) return "?";
        if (parts.Length == 1) return parts[0];
        return $"{parts[^1]} {char.ToUpperInvariant(parts[0][0])}.";
    }
}
