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
public sealed record AiUsageDailyPointDto(DateOnly Date, int Operations, int Failed, long Tokens);

public sealed record AiFeatureSummaryDto(
    AiFeature Feature,
    AiProviderKind Provider,
    bool Configured,
    IReadOnlyList<string> Models,
    AiFeatureStatus Status,
    AiUsageTotalsDto Totals,
    DateTimeOffset? LastUsedAt);

public sealed record AiReportOverviewDto(
    int Days,
    DateOnly From,
    DateOnly To,
    DateTimeOffset? MetricsSince,
    AiUsageTotalsDto Totals,
    AiUsageTotalsDto? Previous,
    IReadOnlyList<AiUsageDailyPointDto> Daily,
    IReadOnlyList<AiFeatureSummaryDto> Features);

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

public sealed record AiUsageErrorRowDto(string ErrorCode, int Count);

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
    IReadOnlyList<AiUsageErrorRowDto> Errors);

public sealed record AiFeatureUserUsageDto(
    long UserId,
    string FullName,
    string Email,
    UserRole Role,
    int Operations,
    int Failed,
    long Tokens,
    DateTimeOffset LastUsedAt);
