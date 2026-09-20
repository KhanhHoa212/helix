namespace Helix.Application.Features.Users.DTOs;

/// <summary>
/// Single-shot counters for the admin dashboard: one GROUP BY query instead
/// of one request per counter (N+1). Property names serialize to camelCase.
/// </summary>
public record UserSummaryDto(
    int TotalUsers,
    int ActiveUsers,
    int PendingUsers,
    int InactiveUsers,
    int AdminCount,
    int CoordinatorCount,
    int MentorCount,
    int StudentCount,
    int HopeSchoolRepresentativeCount);
