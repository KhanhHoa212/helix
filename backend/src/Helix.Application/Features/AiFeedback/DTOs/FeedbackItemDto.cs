using Helix.Domain.Enums;

namespace Helix.Application.Features.AiFeedback.DTOs;

public record FeedbackItemDto(
    string QuestionId,
    QuestionFeedbackStatus Status,
    string Source,
    string? ActiveContentJson,
    string? AiModel,
    short GenerationAttempt,
    long? ApprovedBy,
    string? ApprovedByName,
    DateTimeOffset? ApprovedAt,
    string? RejectionReason,
    int VersionCount,
    DateTimeOffset CreatedAt,
    DateTimeOffset UpdatedAt
);

