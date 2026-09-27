using Helix.Application.Common.Exceptions;

namespace Helix.Application.Features.Assessments;

/// <summary>
/// Shared server-side time rules for assessment attempts.
/// The client countdown is only a UX aid; commands must use these checks too.
/// </summary>
internal static class AssessmentTimePolicy
{
    public static DateTimeOffset GetAttemptExpiresAt(DateTimeOffset startedAt, int timeLimitMinutes) =>
        startedAt.AddMinutes(timeLimitMinutes);

    public static DateTimeOffset GetEffectiveExpiresAt(
        DateTimeOffset startedAt,
        int timeLimitMinutes,
        DateTimeOffset? deadline)
    {
        var attemptExpiry = GetAttemptExpiresAt(startedAt, timeLimitMinutes);
        return deadline.HasValue && deadline.Value < attemptExpiry
            ? deadline.Value
            : attemptExpiry;
    }

    public static bool IsAttemptExpired(
        DateTimeOffset now,
        DateTimeOffset startedAt,
        int timeLimitMinutes,
        DateTimeOffset? deadline)
    {
        return now >= GetAttemptExpiresAt(startedAt, timeLimitMinutes)
            || (deadline.HasValue && now >= deadline.Value);
    }

    public static void RequireAssessmentOpen(DateTimeOffset now, DateTimeOffset? deadline)
    {
        if (deadline.HasValue && now >= deadline.Value)
        {
            throw new ConflictException("This assessment is no longer available.");
        }
    }

    public static void RequireAttemptOpen(
        DateTimeOffset now,
        DateTimeOffset startedAt,
        int timeLimitMinutes,
        DateTimeOffset? deadline)
    {
        if (IsAttemptExpired(now, startedAt, timeLimitMinutes, deadline))
        {
            throw new ConflictException("The attempt time has expired.");
        }
    }
}
