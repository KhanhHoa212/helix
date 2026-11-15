using Helix.Domain.Entities;

namespace Helix.Application.Features.DolphinPond;

public sealed record PondSpeciesProfile(string Key, string GrowthStyle, string SignatureSkin, string SignatureAccessory);
public sealed record PondIngredient(string ItemKey, int Quantity);
public sealed record PondUpgradeRule(int TargetLevel, int WeightGrams, int SuccessPercent, IReadOnlyList<PondIngredient> Ingredients);

public static partial class PondCatalog
{
    public static readonly IReadOnlyList<PondUpgradeRule> Upgrades =
    [
        new(2, 20_000, 50, [new("sea_pearl", 3)]),
        new(3, 60_000, 35, [new("sea_pearl", 5), new("reef_crystal", 2)]),
        new(4, 150_000, 15, [new("reef_crystal", 5), new("ocean_core", 2)]),
        new(5, 220_000, 3, [new("sea_pearl", 10), new("reef_crystal", 10), new("ocean_core", 5)]),
    ];

    public static PondUpgradeRule? NextUpgrade(StudentDolphin dolphin) =>
        Upgrades.FirstOrDefault(r => r.TargetLevel == Level(dolphin) + 1);

    public static int AvailableGrowth(StudentDolphin dolphin, int weight) =>
        Math.Max(0, (NextUpgrade(dolphin)?.WeightGrams ?? int.MaxValue) - weight);

    public static bool UpgradeSucceeded(PondUpgradeRule rule, int roll) =>
        roll is >= 0 and < 100 && roll < rule.SuccessPercent;

    public static readonly IReadOnlyList<PondSpeciesProfile> SpeciesProfiles =
    [
        new("bottlenose", "balanced", "tidal_blue", "tidal_crest"),
        new("irrawaddy", "variety", "river_jade", "river_blossom"),
        new("pink", "rhythm", "rose_quartz", "rose_crown"),
        new("spinner", "combo", "comet_blue", "comet_crest"),
        new("hector", "nibble", "silver_current", "silver_crest"),
        new("orca", "feast", "polar_night", "polar_crown"),
    ];

    public static PondSpeciesProfile Profile(string species) =>
        SpeciesProfiles.FirstOrDefault(p => p.Key == species) ?? SpeciesProfiles[0];

    public static int Level(StudentDolphin dolphin) =>
        dolphin.GrowthLevel ?? Array.IndexOf(Stages, StageFor(dolphin.WeightGrams)) + 1;

    public static string Stage(StudentDolphin dolphin) => Stages[Level(dolphin) - 1];

    public static bool CanUse(PondItem item, StudentDolphin dolphin) =>
        (item.RequiredSpecies is null || item.RequiredSpecies == dolphin.Species) &&
        (item.RequiredStage is null || Array.IndexOf(Stages, item.RequiredStage) < Level(dolphin));

}
