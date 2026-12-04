using System.Text.Json;
using Helix.Application.Common.Exceptions;
using Helix.Domain.Common;

namespace Helix.Infrastructure.Services.AiUsage;

/// <summary>State of the last provider request that completed in a scope.</summary>
internal readonly record struct LastRequest(int? StatusCode, AiRequestFailure Failure, bool IsDailyQuota)
{
    public bool Succeeded => Failure == AiRequestFailure.None && (StatusCode is null || StatusCode is >= 200 and < 300);
}

/// <summary>Maps a failed operation to one of the generic <see cref="AiUsageErrorCodes"/> (first match wins).</summary>
internal static class AiUsageErrors
{
    internal static string Classify(
        string? serviceCode, Exception? exception, bool callerCanceled, LastRequest? last, int requestCount)
    {
        var fromService = FromServiceCode(serviceCode);
        if (fromService is not null) return fromService;

        switch (exception)
        {
            case AiQuotaExceededException quota:
                return quota.Code == AiQuotaExceededException.DailyQuotaCode
                    ? AiUsageErrorCodes.QuotaExhausted : AiUsageErrorCodes.RateLimited;
            case TimeoutException:
                return AiUsageErrorCodes.Timeout;
            case OperationCanceledException when !callerCanceled:
                return AiUsageErrorCodes.Timeout;
            case JsonException:
                return AiUsageErrorCodes.InvalidResponse;
            case HttpRequestException:
                return AiUsageErrorCodes.Unavailable;
        }

        if (requestCount == 0) return AiUsageErrorCodes.NotSent;

        if (last is { } request)
        {
            if (request.Succeeded) return AiUsageErrorCodes.InvalidResponse;
            switch (request.Failure)
            {
                case AiRequestFailure.Canceled: return AiUsageErrorCodes.Timeout;
                case AiRequestFailure.Network: return AiUsageErrorCodes.Unavailable;
            }
            return request.StatusCode switch
            {
                408 => AiUsageErrorCodes.Timeout,
                429 => request.IsDailyQuota ? AiUsageErrorCodes.QuotaExhausted : AiUsageErrorCodes.RateLimited,
                401 or 403 => AiUsageErrorCodes.AccessDenied,
                404 => AiUsageErrorCodes.ModelUnavailable,
                >= 500 => AiUsageErrorCodes.Unavailable,
                >= 400 => AiUsageErrorCodes.RequestFailed,
                _ => AiUsageErrorCodes.Failed
            };
        }

        return AiUsageErrorCodes.Failed;
    }

    /// <summary>Maps a service's own error vocabulary; null when the code is unknown.</summary>
    internal static string? FromServiceCode(string? code)
    {
        if (string.IsNullOrWhiteSpace(code)) return null;
        var value = code.Trim().ToUpperInvariant();
        if (AiUsageErrorCodes.All.Contains(value)) return value;
        if (value.Contains("RATE_LIMIT")) return AiUsageErrorCodes.RateLimited;
        if (value.Contains("QUOTA")) return AiUsageErrorCodes.QuotaExhausted;
        if (value.Contains("TIMEOUT")) return AiUsageErrorCodes.Timeout;
        if (value.Contains("ACCESS_DENIED")) return AiUsageErrorCodes.AccessDenied;
        if (value.Contains("MODEL_UNAVAILABLE")) return AiUsageErrorCodes.ModelUnavailable;
        if (value.Contains("UNAVAILABLE")) return AiUsageErrorCodes.Unavailable;
        if (value.Contains("REQUEST_FAILED")) return AiUsageErrorCodes.RequestFailed;
        if (value.Contains("INVALID") || value.Contains("PARSE") || value.Contains("EMPTY"))
            return AiUsageErrorCodes.InvalidResponse;
        return null;
    }
}
