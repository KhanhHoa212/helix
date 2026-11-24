using Helix.Domain.Entities;

namespace Helix.Application.Contracts.Persistence;

/// <summary>
/// One answer of a placement test and what it leads to, written in a single round trip to the database (see
/// <see cref="IApplicationDbContext.WritePlacementStepAsync"/>). Writes the same rows, in the same order the database's rules need, as the
/// entity-by-entity path; only the number of trips differs.
/// </summary>
/// <param name="Snapshot">The attempt's tracked snapshot. Its progress revision moves to <paramref name="NewProgressRevision"/>, guarded by its
/// current <c>UpdatedAt</c>.</param>
/// <param name="ExposedFamilyId">The answered question's family, counted as seen; null when the block already counted it.</param>
/// <param name="ExposedStimulusId">The block's passage, counted as seen; null unless this is the block's first answer.</param>
/// <param name="NextInBlock">The next question of the same block to show; null when a new block follows.</param>
/// <param name="NewBlock">The block that follows; null when the block goes on.</param>
public sealed record PlacementStepWrite(
    long AttemptId,
    long StudentId,
    AttemptDeliverySnapshot Snapshot,
    long NewProgressRevision,
    PlacementAnswerWrite Answer,
    long BlockId,
    long? ExposedFamilyId,
    long? ExposedStimulusId,
    PlacementPresentationWrite? NextInBlock,
    PlacementBlockWrite? NewBlock);

/// <summary>The answer: the response, each chosen option, and the published system grade.</summary>
public sealed record PlacementAnswerWrite(long DeliveryItemId, long QuestionVersionId, string ResponsePayloadJson, IReadOnlyList<string> OptionKeys,
    string GradingPolicyVersion, decimal EarnedPoints, decimal MaxPoints);

/// <summary>A question shown, with the ability snapshot of that moment.</summary>
public sealed record PlacementPresentationWrite(long DeliveryItemId, string AbilitySnapshotJson);

/// <summary>Closes <paramref name="Closing"/> (guarded by its <c>UpdatedAt</c>) and opens the block that follows, with its questions and its
/// first question shown.</summary>
public sealed record PlacementBlockWrite(DeliveryBlock Closing, long QuestionSetVersionId, int SequenceNo, string IdempotencyKey,
    string PolicySnapshotJson, IReadOnlyList<PlacementItemWrite> Items, int FirstItemSequenceNo, string FirstAbilitySnapshotJson);

public sealed record PlacementItemWrite(long QuestionVersionId, int SequenceNo, decimal MaxPointsSnapshot, string OptionOrderJson, string SelectionReasonJson);

/// <summary>What the write produced: the timestamp it stamped on every row, and the new block's id and its questions' ids by sequence number.</summary>
public sealed record PlacementStepWritten(DateTimeOffset At, long? NewBlockId, IReadOnlyDictionary<int, long> NewItemIds);
