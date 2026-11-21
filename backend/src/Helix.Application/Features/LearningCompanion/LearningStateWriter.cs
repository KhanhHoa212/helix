using System.Text.Json;
using System.Text.Json.Serialization;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.AiPractice.Common;
using Helix.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace Helix.Application.Features.LearningCompanion;

public enum LearningStateOutcome
{
    /// <summary>The state was computed from the ledger and saved.</summary>
    Written,

    /// <summary>The student has no evidence, so there is nothing to compute and nothing was written.</summary>
    NoEvidence,

    /// <summary>The ledger table does not exist yet (the migration is not applied).</summary>
    SchemaMissing,

    /// <summary>A newer state, built from more evidence, was saved by someone else meanwhile, so this one was dropped.</summary>
    Superseded,

    /// <summary>Something went wrong and was logged. The ledger is untouched, so the rebuild command can repair it.</summary>
    Failed,
}

/// <summary>
/// The only writer of <c>StudentAiMemory.SkillMasteryJson</c>. It reads a student's rows from the evidence ledger, projects them
/// with <see cref="SkillMasteryProjector"/> and saves the result, so the state of a skill can always be rebuilt from the ledger.
/// It saves everything pending in the context, so call it after the real action has been committed. It never throws for a
/// storage problem: a failed refresh must not undo the placement or study session that caused it.
/// </summary>
public static class LearningStateWriter
{
    /// <summary>
    /// Rows older than this are not read: with the 21-day half-life they weigh under 0.3% by now. The latest level a Final row
    /// measured is read whatever its age, so a measured level does not vanish just because it is old.
    /// </summary>
    public const int WindowDays = 180;

    internal static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter() },
        DefaultIgnoreCondition = JsonIgnoreCondition.Never,
    };

    public static async Task<LearningStateOutcome> RefreshAsync(
        IApplicationDbContext db,
        long studentId,
        DateTimeOffset now,
        CancellationToken cancellationToken,
        ILogger? logger = null,
        CompanionEvidencePolicy? policy = null)
    {
        try
        {
            return await RefreshCoreAsync(db, studentId, now, cancellationToken, policy ?? CompanionEvidencePolicy.Default);
        }
        catch (OperationCanceledException)
        {
            throw;
        }
        catch (Exception ex)
        {
            logger?.LogWarning(ex, "The skill state of student {StudentId} could not be refreshed; the ledger is intact and a rebuild repairs it.", studentId);
            return LearningStateOutcome.Failed;
        }
    }

    private static async Task<LearningStateOutcome> RefreshCoreAsync(
        IApplicationDbContext db, long studentId, DateTimeOffset now, CancellationToken ct, CompanionEvidencePolicy policy)
    {
        if (!await db.HasLearningLedgerSchemaAsync(ct)) return LearningStateOutcome.SchemaMissing;

        var totalRows = await db.LearningEvidenceLedger.AsNoTracking().CountAsync(e => e.StudentId == studentId, ct);
        if (totalRows == 0) return LearningStateOutcome.NoEvidence;

        var cutoff = now.AddDays(-WindowDays);
        // The recent rows, and (few rows ever carry a level, so reading all the old ones that do is cheap) the old measured ones, in one read;
        // only the latest old one per skill is kept.
        var rows = await db.LearningEvidenceLedger.AsNoTracking()
            .Where(e => e.StudentId == studentId && (e.OccurredAt >= cutoff ||
                e.Finality == nameof(EvidenceFinality.Final) && e.CefrBand != null))
            .OrderBy(e => e.Id).ToListAsync(ct);
        var recent = rows.Where(e => e.OccurredAt >= cutoff).ToList();
        var olderMeasured = rows.Where(e => e.OccurredAt < cutoff)
            .GroupBy(e => e.Skill)
            .Select(g => g.OrderByDescending(e => e.OccurredAt).ThenByDescending(e => e.Id).First());

        var state = SkillMasteryProjector.Project(recent.Concat(olderMeasured).Select(ToEvidence).OfType<LearningEvidence>().ToList(), now, policy);
        var skillIds = await SkillAreaIdsAsync(db, state, ct);
        var json = JsonSerializer.Serialize(Document.From(state, totalRows, now, skillIds), Json);

        var memory = await StudentAiMemoryStore.GetOrCreateAsync(db, studentId, now, ct);
        var superseded = false;
        void Apply(StudentAiMemory row)
        {
            // Two writers can build from different amounts of evidence. The one that saw fewer rows must not overwrite the
            // one that saw more (the ledger only grows, so more rows is always newer).
            superseded = LedgerRowsOf(row.SkillMasteryJson) > totalRows;
            if (superseded) return;
            row.SkillMasteryJson = json;
            row.UpdatedAt = now;
        }

        Apply(memory);
        if (superseded) return LearningStateOutcome.Superseded;
        await StudentAiMemoryStore.SaveAsync(db, memory, Apply, ct);
        return superseded ? LearningStateOutcome.Superseded : LearningStateOutcome.Written;
    }

    private static LearningEvidence? ToEvidence(StudentLearningEvidence row) =>
        Enum.TryParse<EvidenceFinality>(row.Finality, out var finality)
            ? new LearningEvidence(row.Source, row.SourceRef, row.Skill, row.DetailTag, row.ScoreRatio, finality, row.Weight,
                row.CefrBand, row.OccurredAt)
            : null;

    /// <summary>The ids the older readers of this column expect inside "strongestSkill" and "weakestSkill" (0 when the skill has no area).</summary>
    private static async Task<Dictionary<string, long>> SkillAreaIdsAsync(IApplicationDbContext db, CompanionState state, CancellationToken ct)
    {
        var names = new[] { state.StrongestSkill, state.WeakestSkill }.OfType<string>().Distinct().ToArray();
        if (names.Length == 0) return [];
        var areas = await db.SkillAreas.AsNoTracking().Where(s => names.Contains(s.Name)).Select(s => new { s.Name, s.Id }).ToListAsync(ct);
        return areas.GroupBy(a => a.Name, StringComparer.OrdinalIgnoreCase).ToDictionary(g => g.Key, g => (long)g.First().Id, StringComparer.OrdinalIgnoreCase);
    }

    private static int LedgerRowsOf(string? json)
    {
        if (string.IsNullOrWhiteSpace(json)) return 0;
        try
        {
            using var document = JsonDocument.Parse(json);
            return document.RootElement.ValueKind == JsonValueKind.Object &&
                   document.RootElement.TryGetProperty("ledgerRows", out var rows) &&
                   rows.TryGetInt32(out var count) ? count : 0;
        }
        catch (JsonException)
        {
            return 0;
        }
    }

    /// <summary>
    /// What is stored in <c>SkillMasteryJson</c> (version 2). "strongestSkill" and "weakestSkill" keep the shape the first
    /// version of this column used, because the student AI context still reads them.
    /// </summary>
    internal sealed record Document(
        int Version,
        DateTimeOffset ComputedAt,
        int LedgerRows,
        IReadOnlyList<SkillEntry> Skills,
        Highlight? StrongestSkill,
        Highlight? WeakestSkill)
    {
        public static Document From(CompanionState state, int ledgerRows, DateTimeOffset now, IReadOnlyDictionary<string, long> skillIds) =>
            new(2, now, ledgerRows, state.Skills.Select(SkillEntry.From).ToList(),
                HighlightOf(state, state.StrongestSkill, skillIds), HighlightOf(state, state.WeakestSkill, skillIds));

        private static Highlight? HighlightOf(CompanionState state, string? skill, IReadOnlyDictionary<string, long> skillIds) =>
            skill is null ? null
            : new Highlight(skillIds.GetValueOrDefault(skill), skill,
                (int)Math.Round((state.Of(skill).Score ?? 0m) * 100m, MidpointRounding.AwayFromZero));
    }

    internal sealed record Highlight(long Id, string Name, int Percent);

    internal sealed record SkillEntry(
        string Skill,
        MasteryStatus Status,
        decimal? Score,
        decimal Confidence,
        int EvidenceCount,
        DateTimeOffset? LastEvidenceAt,
        MeasuredLevel? Measured)
    {
        public static SkillEntry From(SkillMastery s) =>
            new(s.Skill, s.Status, s.Score, s.Confidence, s.EvidenceCount, s.LastEvidenceAt, s.Measured);
    }
}
