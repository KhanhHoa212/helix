using System.Text.Json;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.LearningCompanion;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.AdaptivePlacement;

/// <summary>What recording one attempt did: whose it was and how many rows were added (0 when it was already recorded).</summary>
internal sealed record PlacementLedgerEntry(long StudentId, int Added);

/// <summary>
/// Writes the evidence of a finished placement attempt to the learning ledger. It reads the result that was saved, so the
/// same code serves a test that has just ended and a result from before the ledger existed: the saved result is the record,
/// the ledger is derived from it, and a missed attempt is filled in later without any harm (the keys make it idempotent).
/// It adds rows to the caller's unit of work and does not save.
/// </summary>
internal static class PlacementLedger
{
    /// <returns>Null when there is nothing to record: the ledger table does not exist yet, the attempt has no readable result
    /// (it was cancelled, or is still running), or its result was made by an algorithm this code does not know.</returns>
    internal static async Task<PlacementLedgerEntry?> RecordAttemptAsync(
        IApplicationDbContext db, long attemptId, DateTimeOffset now, CancellationToken cancellationToken)
    {
        if (!await db.HasLearningLedgerSchemaAsync(cancellationToken)) return null;

        var saved = await (from estimate in db.ResultEstimates.AsNoTracking()
                           join attempt in db.AssessmentAttempts.AsNoTracking() on estimate.AttemptId equals attempt.Id
                           join snapshot in db.AttemptDeliverySnapshots.AsNoTracking() on attempt.Id equals snapshot.AttemptId
                           where attempt.Id == attemptId && estimate.IsCurrent && AdaptivePlacementPolicy.SupportedAlgorithms.Contains(estimate.MethodVersion)
                           orderby estimate.Id descending
                           select new { attempt.StudentId, estimate.EvidenceSummaryJson, snapshot.PolicySnapshotJson })
            .FirstOrDefaultAsync(cancellationToken);
        if (saved is null) return null;

        AdaptivePlacementResult result;
        PlacementPolicyInput policy;
        try
        {
            result = AdaptivePlacementPolicy.Read<AdaptivePlacementResult>(saved.EvidenceSummaryJson);
            policy = AdaptivePlacementPolicy.FromSnapshot(saved.PolicySnapshotJson);
        }
        catch (Exception ex) when (ex is JsonException or ConflictException)
        {
            return null; // a result that cannot be read gives no evidence, and is not worth failing for
        }

        var added = 0;
        foreach (var draft in PlacementEvidenceMapper.Map(result, policy, saved.StudentId))
            if (await LearningEvidenceRecorder.AddAsync(db, draft, now, cancellationToken)) added++;
        return new PlacementLedgerEntry(saved.StudentId, added);
    }
}
