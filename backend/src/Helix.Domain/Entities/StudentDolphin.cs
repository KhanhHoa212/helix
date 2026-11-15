using Helix.Domain.Common;

namespace Helix.Domain.Entities;

/// <summary>
/// The dolphin a student raises in the pond. It grows heavier when fed with
/// food bought from coins earned through study.
/// </summary>
public class StudentDolphin : BaseEntity
{
    public long StudentId { get; set; }

    public string Name { get; set; } = string.Empty;

    public string Species { get; set; } = string.Empty;

    public int WeightGrams { get; set; }

    /// <summary>Null identifies a legacy dolphin whose existing stage is retained on first use.</summary>
    public int? GrowthLevel { get; set; }

    public int UpgradeAttempts { get; set; }

    public int StoredNutritionGrams { get; set; }

    /// <summary>Position in the three-meal feeding rhythm, from zero to two.</summary>
    public int FeedingCycle { get; set; }

    /// <summary>Food keys used by the species' current diet cycle.</summary>
    public string DietHistory { get; set; } = string.Empty;

    public int CoinBalance { get; set; }

    public int CoinsEarnedTotal { get; set; }

    public string? EquippedHat { get; set; }

    public string? EquippedGlasses { get; set; }

    public string? EquippedNeck { get; set; }

    public string? EquippedBack { get; set; }

    public string EquippedSkin { get; set; } = "ocean";

    public string EquippedBackground { get; set; } = "lagoon";

    public string? EquippedEffect { get; set; }

    /// <summary>Decorations and companions shown in the pond, comma-separated, in placement order.</summary>
    public string DecorLayout { get; set; } = string.Empty;

    /// <summary>Vietnam date the stored weight was last brought up to date with daily burn.</summary>
    public DateOnly WeightUpdatedOn { get; set; }

    public DateOnly? LastFedOn { get; set; }

    public DateOnly? LastCheckInDate { get; set; }

    public int CheckInStreak { get; set; }

    /// <summary>
    /// Leaderboard sort key kept in step with the mass on every save. Every dolphin burns the
    /// same share each day, so this order stays correct without being recomputed daily.
    /// </summary>
    public double RankScore { get; set; }

    public virtual User Student { get; set; } = null!;

    public virtual ICollection<DolphinCoinEntry> CoinEntries { get; set; } = new List<DolphinCoinEntry>();

    public virtual ICollection<DolphinInventoryItem> Inventory { get; set; } = new List<DolphinInventoryItem>();
}
