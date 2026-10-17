namespace Helix.Application.Features.Classes.DTOs;

public record ClassSchedulePreviewDto(DateTimeOffset ExpectedClassUpdatedAt,
    int ReplacedSessionsCount, int PlannedSessionsCount, int LinkedMaterialsCount, int LinkedAssignmentsCount,
    bool CanRebuild, string? BlockedReason, IReadOnlyList<SessionSummaryDto> FirstSessions, string ExpectedSessionsVersion,
    bool HasChanges = true, int RetainedCancelledSessionsCount = 0, bool PreservesSessionIds = false);
