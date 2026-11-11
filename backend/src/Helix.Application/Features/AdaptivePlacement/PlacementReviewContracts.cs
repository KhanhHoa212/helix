using System.Text.Json;
using MediatR;

namespace Helix.Application.Features.AdaptivePlacement;

public sealed record GetPlacementReviewQuery(long AttemptId) : IRequest<IReadOnlyList<PlacementReviewItem>>;
public sealed record GetPlacementReviewAudioQuery(long AttemptId, long BlockId) : IRequest<string>;
public sealed record GetPlacementFeedbackQuery(long AttemptId, string Language) : IRequest<PlacementFeedbackView>;
public sealed record GeneratePlacementFeedbackCommand(long AttemptId, string Language) : IRequest<PlacementFeedbackView>;
public sealed record PlacementReviewItem(long ItemId, long BlockId, string SkillCode, string Prompt, string Type,
    string TargetCefr, IReadOnlyList<PlacementOption> Options, string[] SelectedKeys, string[] CorrectKeys,
    JsonElement Explanation, decimal? Earned, decimal Maximum, string? Passage, bool HasAudio, string? Transcript);
public sealed record PlacementFeedbackEvidence(long ItemId, string Observation);
public sealed record PlacementFeedbackContent(string Summary, string[] Strengths, string[] PracticeSuggestions,
    PlacementFeedbackEvidence[] Evidence);
public sealed record PlacementFeedbackView(string Status, string Language, string? Model,
    PlacementFeedbackContent? Content, string? ErrorCode);
