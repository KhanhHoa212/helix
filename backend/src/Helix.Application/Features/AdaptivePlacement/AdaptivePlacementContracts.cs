using MediatR;
using Helix.Application.Common.Responses;

namespace Helix.Application.Features.AdaptivePlacement;

public sealed record PlacementPolicyInput(string StartingLevel, string[] AllowedLevels, int MinimumItems,
    int MaximumItems, int MinimumItemsPerSkill, int Minutes, int AudioGrants, int RoutingWindowItems,
    decimal UpThresholdPercent, decimal DownThresholdPercent, int MinimumItemsPerBand);
public sealed record PlacementPolicySummary(int MinimumItems,int MaximumItems,int MinimumItemsPerSkill,int Minutes,int AudioGrants,string[] Skills);
public sealed record PlacementCapacity(string SkillCode,int QuestionCount,int GroupCount,int? MinimumGroupLoad,
    int StartingLevelQuestionCount,int StartingLevelRequired,IReadOnlyList<string> ThinLevels);
public sealed record PlacementConfiguration(long? PublishedId,int? VersionNumber,DateTimeOffset? PublishedAt,
    bool LegacyRetired,PlacementPolicyInput? Policy,IReadOnlyList<PlacementCapacity> Capacity,string[] Skills);
public sealed record GetPlacementConfigurationQuery : IRequest<PlacementConfiguration>;
public sealed record PreviewPlacementPolicyQuery(PlacementPolicyInput Policy) : IRequest<IReadOnlyList<PlacementCapacity>>;
public sealed record PublishPlacementPolicyCommand(PlacementPolicyInput Policy,long? ExpectedPublishedId) : IRequest<PlacementConfiguration>;
public sealed record ActivatePlacementCommand(long PublishedId) : IRequest<PlacementConfiguration>;
public sealed record AdaptivePlacementAvailability(bool Available,string? Reason,long? ResumeAttemptId,
    long? LatestResultAttemptId,PlacementPolicySummary? Policy,bool IsLive=false);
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
public sealed record RequestAdaptivePlacementAudioCommand(long AttemptId,long BlockId,string RequestKey) : IRequest<PlacementAudioGrant>;
public sealed record GetAdaptivePlacementResultQuery(long AttemptId) : IRequest<AdaptivePlacementResult>;
public sealed record PlacementHistoryRow(long AttemptId,long AssessmentId,string AssessmentTitle,decimal? TotalScore,
    decimal? MaxScore,decimal? Percent,DateTimeOffset TestedAt,string? EstimatedCefr,string? EstimationStatus);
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
    string? SupportedQuestionLevel,IReadOnlyList<PlacementBandEvidence> Bands);
public sealed record AdaptivePlacementResult(long AttemptId,long StudentId,DateTimeOffset CompletedAt,string Status,
    string CompletionReason,string EstimationStatus,string? EstimatedCefr,decimal? Earned,decimal? Maximum,
    string MethodVersion,IReadOnlyList<PlacementSkillEvidence> Skills,int RepeatedItems=0);
