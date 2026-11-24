using MediatR;
using Helix.Application.Common.Responses;

namespace Helix.Application.Features.AdaptivePlacement;

public sealed record PlacementPolicyInput(string StartingLevel, string[] AllowedLevels, int MinimumItems,
    int MaximumItems, int MinimumItemsPerSkill, int Minutes, int AudioGrants, int RoutingWindowItems,
    decimal UpThresholdPercent, decimal DownThresholdPercent, int MinimumItemsPerBand,
    // Settings of the v3 estimator, kept in the snapshot of each attempt. Null for v1 and v2 attempts, which do not use them.
    PlacementEstimatorSettings? Estimator = null);
public sealed record PlacementPolicySummary(int MinimumItems,int MaximumItems,int MinimumItemsPerSkill,int Minutes,int AudioGrants,string[] Skills);
public sealed record PlacementCapacity(string SkillCode,int QuestionCount,int GroupCount,int? MinimumGroupLoad,
    int StartingLevelQuestionCount,int StartingLevelRequired,IReadOnlyList<string> ThinLevels,
    // v3 retake depth: how many question groups (sets) the bank holds at each level, a set sitting at the rounded average of its questions'
    // levels. Only levels that hold a group appear. A student who retakes meets the groups they have not seen first, so the fewer groups
    // a level holds, the sooner a retake repeats questions.
    IReadOnlyDictionary<string,int>? GroupsByLevel=null,
    // How many distinct approved questions the bank holds at each level (each question at its own level). Reading is judged by this,
    // not by groups: a reading set holds several questions, so a few sets already cover many questions.
    IReadOnlyDictionary<string,int>? QuestionsByLevel=null);
public sealed record PlacementConfiguration(long? PublishedId,int? VersionNumber,DateTimeOffset? PublishedAt,
    bool LegacyRetired,PlacementPolicyInput? Policy,IReadOnlyList<PlacementCapacity> Capacity,string[] Skills,
    // Which measurement the published version uses, and whether the database already accepts v3 (so it can be published).
    string? Algorithm=null,bool V3Available=false,
    // False when the published v3 version runs with estimator settings other than the system's current ones: publishing again (without
    // settings, which Coordinators do not edit) gives new tests the current settings. Tests already started keep theirs.
    bool EstimatorCurrent=true);
public sealed record GetPlacementConfigurationQuery : IRequest<PlacementConfiguration>;
public sealed record PreviewPlacementPolicyQuery(PlacementPolicyInput Policy) : IRequest<IReadOnlyList<PlacementCapacity>>;
/// <param name="Algorithm">Which measurement the new version uses (v2 or v3). Null picks v3 once the database accepts it, v2 before that.
/// Publishing v2 again is the way back should v3 ever need to be withdrawn.</param>
public sealed record PublishPlacementPolicyCommand(PlacementPolicyInput Policy,long? ExpectedPublishedId,string? Algorithm=null) : IRequest<PlacementConfiguration>;
public sealed record ActivatePlacementCommand(long PublishedId) : IRequest<PlacementConfiguration>;
public sealed record AdaptivePlacementAvailability(bool Available,string? Reason,long? ResumeAttemptId,
    long? LatestResultAttemptId,PlacementPolicySummary? Policy,bool IsLive=false,
    // When the test that can be resumed runs out of time. Null when there is none: a test whose time has run out is
    // settled (result, or cancelled) instead of being offered for resuming.
    DateTimeOffset? ResumeExpiresAt=null,
    // Set only while the retake cooldown runs: the earliest moment a new test can be started. Null when nothing is holding
    // the student back.
    DateTimeOffset? RetakeAvailableAt=null,
    // The student's level now, by the shared rule (see CurrentLevelRule): the confirmed level, what the newest test said, and whether a lower
    // newest result is waiting for a second one. Null when no finished test set a level.
    string? CurrentLevel=null,string? LatestLevel=null,bool LevelHolding=false);
public sealed record GetAdaptivePlacementAvailabilityQuery : IRequest<AdaptivePlacementAvailability>;
public sealed record StartAdaptivePlacementCommand : IRequest<AdaptivePlacementState>;
public sealed record GetAdaptivePlacementStateQuery(long AttemptId) : IRequest<AdaptivePlacementState>;
public sealed record PlacementAnswer(long ItemId,string[] OptionKeys);
public sealed record SaveAdaptivePlacementAnswersCommand(long AttemptId,long BlockId,long ExpectedRevision,
    PlacementAnswer[] Answers) : IRequest<AdaptivePlacementState>;
public sealed record SubmitAdaptivePlacementBlockCommand(long AttemptId,long BlockId,long ExpectedRevision,
    PlacementAnswer[] Answers) : IRequest<AdaptivePlacementState>;
public sealed record FinishAdaptivePlacementCommand(long AttemptId,long ExpectedRevision,long? BlockId,
    PlacementAnswer[] Answers) : IRequest<AdaptivePlacementState>;
/// <summary>The student quits the test: it ends with no result. Idempotent for a test that already ended.</summary>
public sealed record CancelAdaptivePlacementCommand(long AttemptId) : IRequest<AdaptivePlacementState>;
public sealed record RequestAdaptivePlacementAudioCommand(long AttemptId,long BlockId,string RequestKey) : IRequest<PlacementAudioGrant>;
public sealed record GetAdaptivePlacementResultQuery(long AttemptId) : IRequest<AdaptivePlacementResult>;
public sealed record PlacementHistoryRow(long AttemptId,long AssessmentId,string AssessmentTitle,decimal? TotalScore,
    decimal? MaxScore,decimal? Percent,DateTimeOffset TestedAt,string? EstimatedCefr,string? EstimationStatus,
    // Why the attempt ended (StudentFinished, TimeExpired, ...) and how many questions were answered. Null for a
    // result whose evidence cannot be read, so the list shows it without the extra facts.
    string? CompletionReason=null,int? AnsweredItems=null,
    // The level a finished test did not reach (see AdaptivePlacementResult.NotReachedLevel). Null when not applicable.
    string? NotReachedLevel=null);
public sealed record GetPlacementHistoryQuery(long StudentId,long? ProgramId=null,int PageNumber=1,int PageSize=10)
    : IRequest<PagedResponse<PlacementHistoryRow>>;
public sealed record PlacementOption(string OptionKey,string Content);
public sealed record PlacementQuestion(long ItemId,string Type,string Prompt,IReadOnlyList<PlacementOption> Options,string[] SelectedKeys);
public sealed record PlacementBlock(long Id,int SequenceNo,string SkillCode,string? Passage,bool HasAudio,
    int AudioGrantsUsed,int AudioGrantsAllowed,IReadOnlyList<PlacementQuestion> Questions,string? LastAudioRequestKey=null);
public sealed record AdaptivePlacementState(long AttemptId,string Status,long Revision,DateTimeOffset ServerTime,
    DateTimeOffset ExpiresAt,int SubmittedItems,int DeliveredItems,PlacementPolicySummary Policy,PlacementBlock? Block,
    // Per-item delivery (algorithm v2) grades on submit, so the client's answer-save debounce is
    // redundant there; older in-flight attempts (v1) still need it. See AdaptivePlacementSession.Context.PerItem.
    bool PerItem=true);
public sealed record PlacementAudioGrant(string Url,int GrantNumber,int AllowedGrants,DateTimeOffset ExpiresAt);
public sealed record PlacementBandEvidence(string Level,int Count,decimal Earned,decimal Maximum);
public sealed record PlacementSkillEvidence(int SkillAreaId,string SkillCode,int Count,decimal Earned,decimal Maximum,
    string? SupportedQuestionLevel,IReadOnlyList<PlacementBandEvidence> Bands,
    // v3: what is known about the skill's level, as a mean (PreA1 = 0 ... C2 = 6) and how uncertain it is (standard deviation, in levels).
    // SupportedQuestionLevel is then the skill's estimated level. Null for results made by v1 and v2.
    double? PosteriorMean=null,double? PosteriorSd=null);
public sealed record AdaptivePlacementResult(long AttemptId,long StudentId,DateTimeOffset CompletedAt,string Status,
    string CompletionReason,string EstimationStatus,string? EstimatedCefr,decimal? Earned,decimal? Maximum,
    string MethodVersion,IReadOnlyList<PlacementSkillEvidence> Skills,int RepeatedItems=0,
    // Set when enough was answered in every skill yet no level held up: the lowest level tested properly in a skill with
    // no supported level. "Not yet at this level", as opposed to "not enough answers". Null in every other outcome.
    string? NotReachedLevel=null,
    // v3: how far apart the three skills' levels are, in levels. From 2 on the overall level is only an average and the result says so.
    int? SkillSpread=null);
