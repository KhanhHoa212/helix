using Helix.Domain.Entities;

namespace Helix.Application.Features.DolphinPond;

public sealed record PondMeal(int NutritionAddedGrams, int GrowthGrams, int StoredGrams, int FeedingCycle, string DietHistory);

public static partial class PondCatalog
{
    public const int NibbleGrams = 500;
    public const int FeastGrams = 5_000;

    public static int NutritionWeight(StudentDolphin dolphin) => checked(dolphin.WeightGrams + dolphin.StoredNutritionGrams);

    /// <summary>
    /// Food goes straight into body weight, the same for every species. Any nutrition stored
    /// under the old system is added too, so nothing a student bought is lost.
    /// </summary>
    public static PondMeal PlanMeal(StudentDolphin dolphin, PondItem food)
    {
        var total = NutritionWeight(dolphin);
        var added = Math.Min(AvailableGrowth(dolphin, total), FoodGrowth(food.GrowthGrams, total));
        var growth = dolphin.StoredNutritionGrams + added;
        return new PondMeal(added, growth, 0, 0, string.Empty);
    }

    public static void ApplyMeal(StudentDolphin dolphin, PondMeal meal)
    {
        dolphin.WeightGrams += meal.GrowthGrams;
        dolphin.StoredNutritionGrams = meal.StoredGrams;
        dolphin.FeedingCycle = meal.FeedingCycle;
        dolphin.DietHistory = meal.DietHistory;
    }

    public static void DigestNibble(StudentDolphin dolphin)
    {
        var amount = Math.Min(NibbleGrams, dolphin.StoredNutritionGrams);
        dolphin.WeightGrams += amount;
        dolphin.StoredNutritionGrams -= amount;
    }

    private static readonly double DailyKeepLog = -Math.Log(1 - AbsentDayPercent / 100d);

    /// <summary>
    /// Sort key for combined mass that stays valid on later days without recomputing it.
    /// After the settled day every dolphin loses the same share per day, so
    /// ln(gain) + ln(keep on the settled day) + (settledDay + 1) * -ln(absent keep)
    /// orders dolphins exactly like their mass from tomorrow on. Dolphins with no gain score zero.
    /// </summary>
    public static double RankScore(StudentDolphin dolphin)
    {
        var gain = (long)dolphin.WeightGrams + dolphin.StoredNutritionGrams - StartWeightGrams;
        return gain <= 0 ? 0 : Math.Log(gain) + Math.Log(SettledDayKeep(dolphin.WeightUpdatedOn, dolphin.LastFedOn))
            + (dolphin.WeightUpdatedOn.DayNumber + 1) * DailyKeepLog;
    }

    /// <summary>Today's weight. Stored nutrition from the old system counts as weight; nothing is stored any more.</summary>
    public static (int Weight, int Stored) SettledMass(StudentDolphin dolphin, DateOnly today) =>
        (SettleWeight(NutritionWeight(dolphin), dolphin.WeightUpdatedOn, dolphin.LastFedOn, today), 0);
}
