using Helix.Application.Contracts.Persistence;

namespace Helix.Application.Features.AdaptivePlacement;

/// <summary>
/// The shared placement setup (the bank, its published policy, whether a published assessment delivers it), kept in this API process for
/// <see cref="Lifetime"/>. It is the same for every student and changes only when an admin publishes or retires a placement, yet every
/// availability read and every learning snapshot asked for it: one round trip each, about 85 ms on the shared database.
/// <para>A change shows within the minute. Starting a test never relies on it: the start reads the setup itself.</para>
/// </summary>
public sealed class PlacementLiveSetupCache(TimeProvider? clock = null)
{
    public static readonly TimeSpan Lifetime = TimeSpan.FromSeconds(60);

    private readonly TimeProvider _clock = clock ?? TimeProvider.System;
    // A reference swapped whole, so a reader on another thread never sees half an entry.
    private volatile Entry? _entry;

    private sealed record Entry(DateTimeOffset Until, PlacementLiveSetup? Value);

    internal async Task<PlacementLiveSetup?> GetAsync(IApplicationDbContext db, CancellationToken ct)
    {
        var now = _clock.GetUtcNow();
        if (_entry is { } entry && entry.Until > now) return entry.Value;
        var value = await PlacementConfigurationReader.LiveSetupAsync(db, ct);
        _entry = new Entry(now + Lifetime, value);
        return value;
    }

    /// <summary>Forgets the setup: the next read goes to the database.</summary>
    public void Invalidate() => _entry = null;
}
