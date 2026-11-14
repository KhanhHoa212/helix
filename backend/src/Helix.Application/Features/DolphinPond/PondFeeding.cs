using Helix.Domain.Entities;

namespace Helix.Application.Features.DolphinPond;

public sealed record PondMeal(int NutritionAddedGrams, int GrowthGrams, int StoredGrams, int FeedingCycle, string DietHistory);

public static partial class PondCatalog
{
    public const int NibbleGrams = 500;
    public const int FeastGrams = 5_000;

    public static int NutritionWeight(StudentDolphin dolphin) => checked(dolphin.WeightGrams + dolphin.StoredNutritionGrams);

    /// <summary>Every species buys equal nutrition. Only its delivery into body weight changes.</summary>
    public static PondMeal PlanMeal(StudentDolphin dolphin, PondItem food)
    {
        var total = NutritionWeight(dolphin);
        var added = Math.Min(AvailableGrowth(dolphin, total), FoodGrowth(food.GrowthGrams, total));
        var pool = dolphin.StoredNutritionGrams + added;
        var cycle = (dolphin.FeedingCycle + 1) % 3;
        var history = dolphin.DietHistory.Split(',', StringSplitOptions.RemoveEmptyEntries).ToList();
        var style = Profile(dolphin.Species).GrowthStyle;
        int growth;
        switch (style)
        {
            case "variety":
                if (!history.Contains(food.Key)) history.Add(food.Key);
                growth = history.Count >= 3 ? pool : 0;
                if (growth > 0) history.Clear();
                break;
            case "rhythm":
                growth = cycle == 0 ? pool : 0;
                history.Clear();
                break;
            case "combo":
                var last = history.LastOrDefault();
                var previous = Find(last);
                growth = previous is not null && (previous.GrowthGrams <= 1_300) != (food.GrowthGrams <= 1_300) ? pool : 0;
                history = [food.Key];
                break;
            case "nibble":
                growth = Math.Min(NibbleGrams, pool);
                history.Clear();
                break;
            case "feast":
                growth = pool / FeastGrams * FeastGrams;
                history.Clear();
                break;
            default:
                growth = pool;
                history.Clear();
                break;
        }

        // A partial final cycle must always be able to reach the breakthrough gate.
        if (style != "nibble" && AvailableGrowth(dolphin, total + added) == 0)
        {
            growth = pool;
            cycle = 0;
            history.Clear();
        }
        return new PondMeal(added, growth, pool - growth, cycle, string.Join(',', history));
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

    public static (int Weight, int Stored) SettledMass(StudentDolphin dolphin, DateOnly today)
    {
        var total = NutritionWeight(dolphin);
        var settled = SettleWeight(total, dolphin.WeightUpdatedOn, today);
        var gain = total - StartWeightGrams;
        var stored = gain <= 0 ? 0 : (int)Math.Round((double)dolphin.StoredNutritionGrams *
            (settled - StartWeightGrams) / gain, MidpointRounding.AwayFromZero);
        return (settled - stored, stored);
    }
}
