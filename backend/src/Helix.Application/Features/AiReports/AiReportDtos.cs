using Helix.Application.Contracts.Services;
using Helix.Domain.Enums;

namespace Helix.Application.Features.AiReports;

public enum AiFeatureStatus
{
    Healthy,
    Attention,
    Idle,
    NotConfigured
}

/// <summary>
/// Counts of one feature (or of all of them) in one period. <c>SuccessRate</c> leaves canceled operations out;
/// <c>AverageLatencySeconds</c> is over succeeded operations. Counts, tokens and timings only: never any text.
/// </summary>
public sealed record AiUsageTotalsDto(
    int Operations,
    int Succeeded,
    int Failed,
    int Canceled,
    double? SuccessRate,
    long Requests,
    long InputTokens,
    long OutputTokens,
    long ThinkingTokens,
    double? AverageLatencySeconds,
    int DistinctUsers);

/// <summary>One Vietnam-local day; <c>Tokens</c> is input + output + thinking.</summary>
public sealed record AiUsageDailyPointDto(
    DateOnly Date, int Operations, int Failed, long Tokens, long InputTokens, long OutputTokens, long ThinkingTokens);

/// <summary>One feature over the last 24 hours (rolling, by OccurredAt).</summary>
public sealed record AiRecentActivityDto(
    int Operations, int Succeeded, int Failed, int Canceled, DateTimeOffset? LastFailedAt, string? TopErrorCode);

/// <summary>One model over every feature in the period.</summary>
public sealed record AiOverviewModelRowDto(
    string? Model,
    IReadOnlyList<AiFeature> Features,
    int Operations,
    double? SuccessRate,
    double? AverageLatencySeconds,
    long Requests,
    long InputTokens,
    long OutputTokens,
    long ThinkingTokens,
    int FallbackOperations);

public sealed record AiFeatureSummaryDto(
    AiFeature Feature,
    AiProviderKind Provider,
    bool Configured,
    IReadOnlyList<string> Models,
    AiFeatureStatus Status,
    AiUsageTotalsDto Totals,
    DateTimeOffset? LastUsedAt,
    AiRecentActivityDto Recent);

public sealed record AiReportOverviewDto(
    int Days,
    DateOnly From,
    DateOnly To,
    DateTimeOffset? MetricsSince,
    AiUsageTotalsDto Totals,
    AiUsageTotalsDto? Previous,
    IReadOnlyList<AiUsageDailyPointDto> Daily,
    IReadOnlyList<AiFeatureSummaryDto> Features,
    IReadOnlyList<AiOverviewModelRowDto> ByModel);

public sealed record AiUsageModelRowDto(
    string? Model,
    int Operations,
    double? SuccessRate,
    double? AverageLatencySeconds,
    double? P95LatencySeconds,
    long Requests,
    long InputTokens,
    long OutputTokens,
    long ThinkingTokens,
    int FallbackOperations);

public sealed record AiUsageErrorRowDto(string ErrorCode, int Count, DateTimeOffset LastOccurredAt, string? TopModel);

public sealed record AiUsageErrorModelRowDto(string? Model, int Count);

public sealed record AiUsageErrorDayDto(
    DateOnly Date, IReadOnlyList<AiUsageErrorRowDto> ByCode, IReadOnlyList<AiUsageErrorModelRowDto> ByModel);

public sealed record AiFeatureReportDto(
    AiFeature Feature,
    AiProviderKind Provider,
    bool Configured,
    IReadOnlyList<string> Models,
    AiFeatureStatus Status,
    int Days,
    DateOnly From,
    DateOnly To,
    DateTimeOffset? MetricsSince,
    DateTimeOffset? LastUsedAt,
    AiUsageTotalsDto Totals,
    AiUsageTotalsDto? Previous,
    int SystemOperations,
    IReadOnlyList<AiUsageDailyPointDto> Daily,
    IReadOnlyList<AiUsageModelRowDto> ByModel,
    IReadOnlyList<AiUsageErrorRowDto> Errors,
    AiRecentActivityDto Recent,
    IReadOnlyList<AiUsageErrorModelRowDto> ErrorsByModel,
    IReadOnlyList<AiUsageErrorDayDto> ErrorDays);

public sealed record AiFeatureUserUsageDto(
    long UserId,
    string FullName,
    string Email,
    UserRole Role,
    int Operations,
    int Failed,
    long Tokens,
    DateTimeOffset LastUsedAt);
