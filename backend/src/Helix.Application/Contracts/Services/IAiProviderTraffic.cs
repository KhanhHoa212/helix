namespace Helix.Application.Contracts.Services;

/// <summary>
/// Calls this process made to the AI provider (Gemini), counted from the HTTP responses in memory.
/// One feature call can make several HTTP calls (retries, fallback models), so these are attempts, not features.
/// </summary>
public interface IAiProviderTraffic
{
    /// <summary>An API key is set, so the AI features can run at all.</summary>
    bool Configured { get; }

    AiTrafficSnapshot Read(DateTimeOffset now);
}

/// <param name="WindowMinutes">Length of the recent window the counts cover.</param>
/// <param name="Calls">Calls answered in the window.</param>
/// <param name="Failures">Calls that failed in the window (every kind below).</param>
/// <param name="QuotaLimited">Refused with 429: the key ran out of quota or hit the rate limit.</param>
/// <param name="AuthFailures">Refused with 401/403: the key is wrong, revoked or lacks access.</param>
/// <param name="Rejected">Other 4xx answers (bad request, unknown model).</param>
/// <param name="Unavailable">5xx answers: the provider is overloaded or down.</param>
/// <param name="Timeouts">No answer in time, or the connection failed.</param>
/// <param name="AverageMs">Average time of the successful calls in the window.</param>
/// <param name="CallsSinceStart">Calls since the process started.</param>
/// <param name="FailuresSinceStart">Failed calls since the process started.</param>
/// <param name="LastSuccessAt">Latest successful call.</param>
/// <param name="LastFailureAt">Latest failed call.</param>
/// <param name="LastFailureKind"><c>quota</c>, <c>auth</c>, <c>rejected</c>, <c>unavailable</c> or <c>timeout</c>.</param>
/// <param name="ConsecutiveFailures">Failed calls in a row since the last success.</param>
/// <param name="Models">Calls per model in the window, most used first.</param>
public sealed record AiTrafficSnapshot(
    int WindowMinutes,
    int Calls,
    int Failures,
    int QuotaLimited,
    int AuthFailures,
    int Rejected,
    int Unavailable,
    int Timeouts,
    int? AverageMs,
    long CallsSinceStart,
    long FailuresSinceStart,
    DateTimeOffset? LastSuccessAt,
    DateTimeOffset? LastFailureAt,
    string? LastFailureKind,
    int ConsecutiveFailures,
    IReadOnlyList<AiModelCount> Models);

public sealed record AiModelCount(string Model, int Calls, int Failures);
