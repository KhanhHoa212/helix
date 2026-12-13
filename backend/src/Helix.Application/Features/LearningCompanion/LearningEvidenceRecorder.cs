using System.Text.Json;
using Helix.Application.Contracts.Persistence;
using Helix.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.LearningCompanion;

/// <summary>What a feature wants written to the evidence ledger. The weight is not part of it: the policy decides it.</summary>
/// <param name="IdempotencyKey">Unique per real-world event (for example <c>placement:{attemptId}:{skill}</c>).</param>
public sealed record LearningEvidenceDraft(
    long StudentId,
    string Source,
    string SourceRef,
    string Skill,
    EvidenceFinality Finality,
    decimal? ScoreRatio,
    DateTimeOffset OccurredAt,
    string IdempotencyKey,
    string? DetailTag = null,
    string? CefrBand = null,
    bool NeedsRecheck = false,
    string? DetailJson = null);

/// <summary>
/// Adds rows to the evidence ledger. It does not save: the row joins the caller's unit of work, so it commits or rolls back
/// together with the real action it describes (the placement result, the finished session). It makes no network or AI call.
/// </summary>
public static class LearningEvidenceRecorder
{
    private static readonly string[] Bands = ["PreA1", "A1", "A2", "B1", "B2", "C1", "C2"];

    /// <summary>
    /// Adds one row. Returns false, and adds nothing, when the ledger table does not exist yet or when a row with the same
    /// key was already recorded (in the database or earlier in this unit of work). An invalid draft is a programming error and throws.
    /// </summary>
    public static async Task<bool> AddAsync(
        IApplicationDbContext db,
        LearningEvidenceDraft draft,
        DateTimeOffset now,
        CancellationToken cancellationToken,
        CompanionEvidencePolicy? policy = null)
    {
        var row = ToRow(draft, now, policy ?? CompanionEvidencePolicy.Default);

        if (!await db.HasLearningLedgerSchemaAsync(cancellationToken)) return false;

        // Rows added earlier in the same unit of work are not in the database yet.
        var pending = db.LearningEvidenceLedger.Local;
        if (pending is not null && pending.Any(e => e.IdempotencyKey == row.IdempotencyKey)) return false;
        if (await db.LearningEvidenceLedger.AsNoTracking().AnyAsync(e => e.IdempotencyKey == row.IdempotencyKey, cancellationToken))
            return false;

        db.LearningEvidenceLedger.Add(row);
        return true;
    }

    /// <summary>
    /// Adds several rows at once, with one read for all their keys instead of one per row. Same rules as <see cref="AddAsync"/>: a row whose key
    /// is already recorded is skipped. Returns how many were added.
    /// </summary>
    public static async Task<int> AddManyAsync(
        IApplicationDbContext db,
        IEnumerable<LearningEvidenceDraft> drafts,
        DateTimeOffset now,
        CancellationToken cancellationToken,
        CompanionEvidencePolicy? policy = null)
    {
        var rows = drafts.Select(d => ToRow(d, now, policy ?? CompanionEvidencePolicy.Default)).ToList();
        if (rows.Count == 0 || !await db.HasLearningLedgerSchemaAsync(cancellationToken)) return 0;

        var keys = rows.Select(r => r.IdempotencyKey).Distinct().ToArray();
        var recorded = (await db.LearningEvidenceLedger.AsNoTracking().Where(e => keys.Contains(e.IdempotencyKey))
            .Select(e => e.IdempotencyKey).ToListAsync(cancellationToken)).ToHashSet(StringComparer.Ordinal);
        // Rows added earlier in the same unit of work are not in the database yet.
        var pending = db.LearningEvidenceLedger.Local;
        var added = 0;
        foreach (var row in rows)
        {
            if (recorded.Contains(row.IdempotencyKey) || pending is not null && pending.Any(e => e.IdempotencyKey == row.IdempotencyKey)) continue;
            db.LearningEvidenceLedger.Add(row);
            recorded.Add(row.IdempotencyKey);
            added++;
        }
        return added;
    }

    /// <summary>Checks a draft against the rules the database also enforces, and turns it into a row with the policy's weight.</summary>
    internal static StudentLearningEvidence ToRow(LearningEvidenceDraft d, DateTimeOffset now, CompanionEvidencePolicy policy)
    {
        Require(d.StudentId > 0, "A student is required.");
        Require(!string.IsNullOrWhiteSpace(d.Source) && d.Source.Length <= 40, "The source is required (at most 40 characters).");
        Require(!string.IsNullOrWhiteSpace(d.SourceRef) && d.SourceRef.Length <= 80, "The source reference is required (at most 80 characters).");
        Require(!string.IsNullOrWhiteSpace(d.IdempotencyKey) && d.IdempotencyKey.Length <= 160, "The idempotency key is required (at most 160 characters).");
        Require(CompanionSkills.All.Contains(d.Skill), $"'{d.Skill}' is not a companion skill.");
        Require(d.DetailTag is null || d.DetailTag.Length <= 120, "The detail tag is at most 120 characters.");

        var weight = policy.WeightFor(d.Source, d.Finality, d.Skill)
            ?? throw new InvalidOperationException($"Evidence from {d.Source} may not be recorded as {d.Finality}.");

        if (d.Finality == EvidenceFinality.Engagement)
            Require(d.ScoreRatio is null, "Engagement evidence carries no score.");
        else
            Require(d.ScoreRatio is >= 0m and <= 1m, "Scored evidence needs a score from 0 to 1.");

        Require(d.CefrBand is null || d.Finality == EvidenceFinality.Final && Bands.Contains(d.CefrBand),
            "A level can only be set by Final evidence, and must be one of PreA1 to C2.");

        var detail = string.IsNullOrWhiteSpace(d.DetailJson) ? "{}" : d.DetailJson;
        Require(IsJsonObject(detail), "The detail must be a JSON object.");

        return new StudentLearningEvidence
        {
            StudentId = d.StudentId,
            Source = d.Source,
            SourceRef = d.SourceRef,
            Skill = d.Skill,
            DetailTag = string.IsNullOrWhiteSpace(d.DetailTag) ? null : d.DetailTag.Trim(),
            // numeric(5,4): rounding here keeps what is stored identical to what a rebuild reads back.
            ScoreRatio = d.ScoreRatio is { } ratio ? Math.Round(ratio, 4, MidpointRounding.AwayFromZero) : null,
            Finality = d.Finality.ToString(),
            Weight = weight,
            CefrBand = d.CefrBand,
            NeedsRecheck = d.NeedsRecheck,
            DetailJson = detail,
            OccurredAt = d.OccurredAt,
            RecordedAt = now,
            IdempotencyKey = d.IdempotencyKey,
        };
    }

    private static void Require(bool condition, string message)
    {
        if (!condition) throw new ArgumentException(message);
    }

    private static bool IsJsonObject(string json)
    {
        try
        {
            using var document = JsonDocument.Parse(json);
            return document.RootElement.ValueKind == JsonValueKind.Object;
        }
        catch (JsonException)
        {
            return false;
        }
    }
}
