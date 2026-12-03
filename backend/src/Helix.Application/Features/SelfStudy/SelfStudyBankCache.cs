using System.Collections.Concurrent;
using Helix.Application.Contracts.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.SelfStudy;

/// <summary>
/// The approved self-study bank, kept in this API process for a short while. Reading it is the slowest query of self-study (about a
/// second on the shared database), and both starting a session and every background AI check need it.
/// <para>Only the list used for choosing is kept: ids, levels and knowledge points, never a question's text or answer key, and it is
/// never sent to a browser. A question retired or edited inside the minute is still never served: a new session checks the questions
/// it picked (<see cref="SelfStudyBank.StillUsableAsync"/>) and reads the bank again when one has gone. A newly approved question
/// appears within the minute.</para>
/// </summary>
public sealed class SelfStudyBankCache(TimeProvider? clock = null)
{
    public static readonly TimeSpan Lifetime = TimeSpan.FromSeconds(60);

    private readonly TimeProvider _clock = clock ?? TimeProvider.System;
    private readonly ConcurrentDictionary<string, (DateTimeOffset Until, object Value)> _entries = new(StringComparer.Ordinal);

    public Task<List<BankQuestion>> QuestionsAsync(IApplicationDbContext db, List<int> areaIds, CancellationToken cancellationToken) =>
        GetAsync("questions:" + Key(areaIds), () => SelfStudyBank.QuestionsAsync(db, areaIds, cancellationToken));

    public Task<List<BankPassage>> PassagesAsync(IApplicationDbContext db, List<int> areaIds, CancellationToken cancellationToken) =>
        GetAsync("passages:" + Key(areaIds), () => SelfStudyBank.PassagesAsync(db, areaIds, cancellationToken));

    /// <summary>How many usable sets each skill area has (<see cref="LearningCompanion.Recommendations.SelfStudyCatalog"/>).</summary>
    public async Task<Dictionary<int, int>> SetCountsBySkillAreaAsync(IApplicationDbContext db, CancellationToken cancellationToken)
    {
        var rows = await GetAsync("set-counts", async () =>
            (await LearningCompanion.Recommendations.SelfStudyCatalog.SetCountsBySkillAreaAsync(db, cancellationToken)).ToList());
        return rows.ToDictionary(row => row.Key, row => row.Value);
    }

    /// <summary>Forgets everything: the next read goes to the database.</summary>
    public void Invalidate() => _entries.Clear();

    private async Task<List<T>> GetAsync<T>(string key, Func<Task<List<T>>> read)
    {
        var now = _clock.GetUtcNow();
        if (_entries.TryGetValue(key, out var entry) && entry.Until > now) return [.. (List<T>)entry.Value];
        var fresh = await read();
        _entries[key] = (now + Lifetime, fresh);
        // A copy each time: callers add the AI drafts to the list they get.
        return [.. fresh];
    }

    private static string Key(IEnumerable<int> areaIds) => string.Join(',', areaIds.Order());
}

public static class SelfStudyBankReads
{
    /// <summary>The single questions, from the cache when there is one.</summary>
    public static Task<List<BankQuestion>> QuestionsAsync(IApplicationDbContext db, SelfStudyBankCache? cache, List<int> areaIds,
        CancellationToken cancellationToken) =>
        cache is null ? SelfStudyBank.QuestionsAsync(db, areaIds, cancellationToken) : cache.QuestionsAsync(db, areaIds, cancellationToken);

    /// <summary>The reading passages, from the cache when there is one.</summary>
    public static Task<List<BankPassage>> PassagesAsync(IApplicationDbContext db, SelfStudyBankCache? cache, List<int> areaIds,
        CancellationToken cancellationToken) =>
        cache is null ? SelfStudyBank.PassagesAsync(db, areaIds, cancellationToken) : cache.PassagesAsync(db, areaIds, cancellationToken);
}
