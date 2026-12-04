using Helix.Application.Common.Exceptions;
using System.Text.Json;
using Helix.Infrastructure.Services.AiUsage;

namespace Helix.UnitTests.Services.AiUsage;

public class AiUsageErrorsTests
{
    [Theory]
    [InlineData("CATALOG_AI_RATE_LIMITED", "AI_RATE_LIMITED")]
    [InlineData("CATALOG_AI_QUOTA_EXHAUSTED", "AI_QUOTA_EXHAUSTED")]
    [InlineData("AI_DAILY_QUOTA", "AI_QUOTA_EXHAUSTED")]
    [InlineData("ASSISTANT_AI_TIMEOUT", "AI_TIMEOUT")]
    [InlineData("CATALOG_AI_MODEL_UNAVAILABLE", "AI_MODEL_UNAVAILABLE")]
    [InlineData("CATALOG_AI_UNAVAILABLE", "AI_UNAVAILABLE")]
    [InlineData("CATALOG_AI_ACCESS_DENIED", "AI_ACCESS_DENIED")]
    [InlineData("CATALOG_AI_REQUEST_FAILED", "AI_REQUEST_FAILED")]
    [InlineData("CATALOG_AI_INVALID_RESPONSE", "AI_INVALID_RESPONSE")]
    [InlineData("CATALOG_AI_PARSE_ERROR", "AI_INVALID_RESPONSE")]
    [InlineData("CATALOG_AI_EMPTY", "AI_INVALID_RESPONSE")]
    [InlineData("AI_NOT_SENT", "AI_NOT_SENT")]
    public void FromServiceCode_KnownVocabulary_MapsToGenericCode(string code, string expected) =>
        Assert.Equal(expected, AiUsageErrors.FromServiceCode(code));

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("SOMETHING_ELSE")]
    public void FromServiceCode_UnknownCode_ReturnsNull(string? code) =>
        Assert.Null(AiUsageErrors.FromServiceCode(code));

    [Fact]
    public void Classify_ServiceCodeWins_OverExceptionAndRequests() =>
        Assert.Equal("AI_RATE_LIMITED", AiUsageErrors.Classify("CATALOG_AI_RATE_LIMITED",
            new JsonException(), false, new LastRequest(500, AiRequestFailure.HttpStatus, false), 3));

    [Fact]
    public void Classify_QuotaExceptionDaily_ReturnsQuota() =>
        Assert.Equal("AI_QUOTA_EXHAUSTED", AiUsageErrors.Classify(null,
            new AiQuotaExceededException("x", AiQuotaExceededException.DailyQuotaCode), false, null, 0));

    [Fact]
    public void Classify_QuotaExceptionRateLimit_ReturnsRateLimited() =>
        Assert.Equal("AI_RATE_LIMITED", AiUsageErrors.Classify(null,
            new AiQuotaExceededException("x", AiQuotaExceededException.RateLimitCode), false, null, 0));

    [Fact]
    public void Classify_OperationCanceledCallerNotCanceled_ReturnsTimeout() =>
        Assert.Equal("AI_TIMEOUT", AiUsageErrors.Classify(null, new OperationCanceledException(), false, null, 1));

    [Fact]
    public void Classify_TimeoutException_ReturnsTimeout() =>
        Assert.Equal("AI_TIMEOUT", AiUsageErrors.Classify(null, new TimeoutException(), false, null, 1));

    [Fact]
    public void Classify_OperationCanceledCallerCanceled_FallsThroughToRequests() =>
        Assert.Equal("AI_NOT_SENT", AiUsageErrors.Classify(null, new OperationCanceledException(), true, null, 0));

    [Fact]
    public void Classify_JsonException_ReturnsInvalidResponse() =>
        Assert.Equal("AI_INVALID_RESPONSE", AiUsageErrors.Classify(null, new JsonException(), false, null, 1));

    [Fact]
    public void Classify_HttpRequestException_ReturnsUnavailable() =>
        Assert.Equal("AI_UNAVAILABLE", AiUsageErrors.Classify(null, new HttpRequestException(), false, null, 1));

    [Fact]
    public void Classify_NoRequests_ReturnsNotSent() =>
        Assert.Equal("AI_NOT_SENT", AiUsageErrors.Classify(null, null, false, null, 0));

    [Theory]
    [InlineData(429, true, "AI_QUOTA_EXHAUSTED")]
    [InlineData(429, false, "AI_RATE_LIMITED")]
    [InlineData(408, false, "AI_TIMEOUT")]
    [InlineData(401, false, "AI_ACCESS_DENIED")]
    [InlineData(403, false, "AI_ACCESS_DENIED")]
    [InlineData(404, false, "AI_MODEL_UNAVAILABLE")]
    [InlineData(500, false, "AI_UNAVAILABLE")]
    [InlineData(503, false, "AI_UNAVAILABLE")]
    [InlineData(400, false, "AI_REQUEST_FAILED")]
    public void Classify_LastRequestHttpStatus_MapsByStatus(int status, bool daily, string expected) =>
        Assert.Equal(expected, AiUsageErrors.Classify(null, null, false,
            new LastRequest(status, AiRequestFailure.HttpStatus, daily), 1));

    [Fact]
    public void Classify_LastRequestCanceled_ReturnsTimeout() =>
        Assert.Equal("AI_TIMEOUT", AiUsageErrors.Classify(null, null, false,
            new LastRequest(null, AiRequestFailure.Canceled, false), 1));

    [Fact]
    public void Classify_LastRequestNetwork_ReturnsUnavailable() =>
        Assert.Equal("AI_UNAVAILABLE", AiUsageErrors.Classify("UNKNOWN_CODE", null, false,
            new LastRequest(null, AiRequestFailure.Network, false), 1));

    [Fact]
    public void Classify_LastRequestSucceededButOperationFailed_ReturnsInvalidResponse() =>
        Assert.Equal("AI_INVALID_RESPONSE", AiUsageErrors.Classify(null, new ConflictException("x"), false,
            new LastRequest(200, AiRequestFailure.None, false), 1));

    [Fact]
    public void Classify_NothingKnownButRequestStarted_ReturnsFailed() =>
        Assert.Equal("AI_FAILED", AiUsageErrors.Classify(null, null, false, null, 1));
}
