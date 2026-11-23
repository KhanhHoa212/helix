namespace Helix.Application.Features.AdaptivePlacement;

/// <summary>One finished placement result reduced to what the rule needs. <paramref name="Level"/> is null for a result that set no level.</summary>
internal sealed record LevelResult(long AttemptId, DateTimeOffset At, string? Level, bool IsV3);

/// <summary>
/// What a student's level is "now" after several tests. <see cref="Confirmed"/> is the level to show and use;
/// <see cref="Latest"/> is what the newest test said; <see cref="Holding"/> is true while a lower newest result is waiting for a second
/// one before the confirmed level comes down, in which case <see cref="HeldLevel"/> is that lower result.
/// </summary>
internal sealed record CurrentLevel(string? Confirmed, long? ConfirmedAttemptId, string? Latest, bool Holding, string? HeldLevel)
{
    internal static readonly CurrentLevel None = new(null, null, null, false, null);
}

/// <summary>
/// The one rule for a student's current level, shared by the student's own card, the Coordinator overview, the AI context and the skill
/// state of the learning ledger (which applies it per skill). Pure: no database, no clock.
/// A higher or equal result is taken at once. A lower one is held until a second lower one confirms it, and then the level drops to the
/// higher of those two. A luckily high test is rare in a test of thirty to forty questions, while a low one can come from tiredness or
/// haste, so rising is quick and falling needs a second opinion. A result that set no level changes nothing. A level confirmed by a v2
/// result is not protected from a v3 result, because v2 placed students too low and so is not worth holding on to.
/// </summary>
internal static class CurrentLevelRule
{
    internal static CurrentLevel Resolve(IEnumerable<LevelResult> results)
    {
        LevelResult? confirmed = null, held = null, latest = null;
        foreach (var result in results.Where(r => r.Level is not null).OrderBy(r => r.At).ThenBy(r => r.AttemptId))
        {
            latest = result;
            if (confirmed is null || Rank(result) >= Rank(confirmed) || (result.IsV3 && !confirmed.IsV3))
            {
                confirmed = result;
                held = null;
            }
            else if (held is null)
                held = result;
            else
            {
                // Two lower results in a row: the level comes down to the higher of the two.
                confirmed = Rank(held) >= Rank(result) ? held : result;
                held = null;
            }
        }
        return confirmed is null ? CurrentLevel.None : new(confirmed.Level, confirmed.AttemptId, latest!.Level, held is not null, held?.Level);
    }

    private static int Rank(LevelResult result) => AdaptivePlacementPolicy.Rank(result.Level!);
}
