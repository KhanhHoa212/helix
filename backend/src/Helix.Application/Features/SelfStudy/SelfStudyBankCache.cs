using System.Collections.Concurrent;
using Helix.Application.Contracts.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

namespace Helix.Application.Features.SelfStudy;

/// <summary>
/// The approved self-study bank, kept in this API process for a short while. Reading it is the slowest query of self-study (about a
/// second on the shared database), and both starting a session and every background AI check need it.
/// <para>Only the list used for choosing is kept: ids, levels and knowledge points, never a question's text or answer key, and it is
/// never sent to a browser. A question retired or edited inside the minute is still never served: a new session checks the questions
/// it picked (<see cref="SelfStudyBank.StillUsableAsync"/>) and reads the bank again when one has gone. A newly approved question
/// appears within the minute.</para>
/// <para>Once an entry is older than a minute it is not waited for: the reader that finds it gets the old list at once and a refresh
/// runs in the background (in its own scope, so a finished request cannot cancel it), so the one student who happened to come first
/// after the minute no longer pays the second it takes to read the bank. Beyond <see cref="StaleGrace"/> (or without a scope factory,
/// as in a test) the reader reads it as before.</para>
/// </summary>
public sealed class SelfStudyBankCache(TimeProvider? clock = null, IServiceScopeFactory? scopes = null,
    ILogger<SelfStudyBankCache>? logger = null)
{
    public static readonly TimeSpan Lifetime = TimeSpan.FromSeconds(60);

    /// <summary>How long past its minute an entry may still be handed out while it is being refreshed.</summary>
    public static readonly TimeSpan StaleGrace = TimeSpan.FromMinutes(10);

    private readonly TimeProvider _clock = clock ?? TimeProvider.System;

    /// <summary>The fingerprint of each AI draft's content as last read (<see cref="Ai.SelfStudyAiData.ServableDraftsAsync"/>).</summary>
    public Ai.SelfStudyDraftContent DraftContent { get; } = new();
    private readonly ConcurrentDictionary<string, (DateTimeOffset Until, object Value)> _entries = new(StringComparer.Ordinal);
    private readonly ConcurrentDictionary<string, Task> _refreshing = new(StringComparer.Ordinal);

    public Task<List<BankQuestion>> QuestionsAsync(IApplicationDbContext db, List<int> areaIds, CancellationToken cancellationToken,
        bool force = false) =>
        GetAsync("questions:" + Key(areaIds), db, cancellationToken, (d, token) => SelfStudyBank.QuestionsAsync(d, areaIds, token), force);

    public Task<List<BankPassage>> PassagesAsync(IApplicationDbContext db, List<int> areaIds, CancellationToken cancellationToken,
        bool force = false) =>
        GetAsync("passages:" + Key(areaIds), db, cancellationToken, (d, token) => SelfStudyBank.PassagesAsync(d, areaIds, token), force);

    /// <summary>How many usable sets each skill area has (<see cref="LearningCompanion.Recommendations.SelfStudyCatalog"/>).</summary>
    public async Task<Dictionary<int, int>> SetCountsBySkillAreaAsync(IApplicationDbContext db, CancellationToken cancellationToken,
        bool force = false)
    {
        var rows = await GetAsync("set-counts", db, cancellationToken, async (d, token) =>
            (await LearningCompanion.Recommendations.SelfStudyCatalog.SetCountsBySkillAreaAsync(d, token)).ToList(), force);
        return rows.ToDictionary(row => row.Key, row => row.Value);
    }

    /// <summary>
    /// The skill areas (id and name). A handful of rows that almost never change, yet every start, recommendation and proficiency read
    /// asked for them: one round trip each, about 85 ms on the shared database.
    /// </summary>
    public Task<List<(int Id, string Name)>> SkillAreasAsync(IApplicationDbContext db, CancellationToken cancellationToken,
        bool force = false) =>
        GetAsync("skill-areas", db, cancellationToken, async (d, token) =>
            (await d.SkillAreas.AsNoTracking().Select(a => new { a.Id, a.Name }).ToListAsync(token))
                .Select(a => (a.Id, a.Name)).ToList(), force);

    /// <summary>
    /// Reads everything a start and the recommendations ask of the bank again, whether or not it has expired: the skill areas, the
    /// set counts, and for each skill the questions (or, for Reading, the passages). Run on a timer a little shorter than
    /// <see cref="Lifetime"/> (see the bank warmer), so no student ever waits for the second the bank takes to read, not even the
    /// first one after the API starts.
    /// </summary>
    public async Task WarmAsync(IApplicationDbContext db, CancellationToken cancellationToken)
    {
        var areas = await SkillAreasAsync(db, cancellationToken, force: true);
        await SetCountsBySkillAreaAsync(db, cancellationToken, force: true);
        foreach (var skill in SelfStudyPolicy.Skills)
        {
            var areaIds = SelfStudyBank.AreaIds(areas, skill);
            if (areaIds.Count == 0) continue;
            if (skill == LearningCompanion.CompanionSkills.Reading) await PassagesAsync(db, areaIds, cancellationToken, force: true);
            else await QuestionsAsync(db, areaIds, cancellationToken, force: true);
        }
    }

    /// <summary>Forgets everything: the next read goes to the database.</summary>
    public void Invalidate() => _entries.Clear();

    private async Task<List<T>> GetAsync<T>(string key, IApplicationDbContext db, CancellationToken cancellationToken,
        Func<IApplicationDbContext, CancellationToken, Task<List<T>>> read, bool force = false)
    {
        var now = _clock.GetUtcNow();
        if (!force && _entries.TryGetValue(key, out var entry))
        {
            if (entry.Until > now) return [.. (List<T>)entry.Value];
            if (scopes is not null && now < entry.Until + StaleGrace)
            {
                RefreshInBackground(key, read);
                return [.. (List<T>)entry.Value];
            }
        }
        var fresh = await read(db, cancellationToken);
        _entries[key] = (now + Lifetime, fresh);
        // A copy each time: callers add the AI drafts to the list they get.
        return [.. fresh];
    }

    private void RefreshInBackground<T>(string key, Func<IApplicationDbContext, CancellationToken, Task<List<T>>> read)
    {
        var done = new TaskCompletionSource();
        if (!_refreshing.TryAdd(key, done.Task)) return; // one refresh per entry at a time
        _ = Task.Run(async () =>
        {
            try
            {
                using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(30));
                using var scope = scopes!.CreateScope();
                var db = scope.ServiceProvider.GetRequiredService<IApplicationDbContext>();
                var fresh = await read(db, timeout.Token);
                _entries[key] = (_clock.GetUtcNow() + Lifetime, fresh);
            }
            catch (Exception e)
            {
                // The old list stays; the next reader tries again, and a reader past the grace reads it itself.
                logger?.LogWarning(e, "Refreshing the self-study bank cache entry {Key} failed.", key);
            }
            finally
            {
                _refreshing.TryRemove(key, out _);
                done.SetResult();
            }
        });
    }

    /// <summary>Completes when no background refresh is running. For tests.</summary>
    public Task WhenIdleAsync() => Task.WhenAll(_refreshing.Values);

    private static string Key(IEnumerable<int> areaIds) => string.Join(',', areaIds.Order());
}

public static class SelfStudyBankReads
{
    /// <summary>The single questions, from the cache when there is one.</summary>
    public static Task<List<BankQuestion>> QuestionsAsync(IApplicationDbContext db, SelfStudyBankCache? cache, List<int> areaIds,
        CancellationToken cancellationToken) =>
        cache is null ? SelfStudyBank.QuestionsAsync(db, areaIds, cancellationToken) : cache.QuestionsAsync(db, areaIds, cancellationToken);

    /// <summary>The skill areas, from the cache when there is one.</summary>
    public static async Task<List<(int Id, string Name)>> SkillAreasAsync(IApplicationDbContext db, SelfStudyBankCache? cache,
        CancellationToken cancellationToken) =>
        cache is not null
            ? await cache.SkillAreasAsync(db, cancellationToken)
            : (await db.SkillAreas.AsNoTracking().Select(a => new { a.Id, a.Name }).ToListAsync(cancellationToken))
                .Select(a => (a.Id, a.Name)).ToList();

    /// <summary>The reading passages, from the cache when there is one.</summary>
    public static Task<List<BankPassage>> PassagesAsync(IApplicationDbContext db, SelfStudyBankCache? cache, List<int> areaIds,
        CancellationToken cancellationToken) =>
        cache is null ? SelfStudyBank.PassagesAsync(db, areaIds, cancellationToken) : cache.PassagesAsync(db, areaIds, cancellationToken);
}
