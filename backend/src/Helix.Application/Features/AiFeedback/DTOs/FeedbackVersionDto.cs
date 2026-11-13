using Helix.Domain.Enums;

namespace Helix.Application.Features.AiFeedback.DTOs;

public record FeedbackVersionDto(
    short VersionNumber,
    string ContentJson,
    string StatusSnapshot,
    string SourceSnapshot,
    long ChangedBy,
    string ChangedByName,
    FeedbackChangeType ChangeType,
    string? ChangeNote,
    DateTimeOffset CreatedAt
);

