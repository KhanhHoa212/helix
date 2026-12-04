namespace Helix.Application.Contracts.Services;

/// <summary>
/// What this API process knows about itself and nothing in the database records: which build is running,
/// since when, how its recent requests went and what the in-memory pronunciation queue holds.
/// Everything is per process and starts again from zero when the server restarts.
/// </summary>
public interface IServerRuntimeState
{
    ServerRuntimeInfo Info { get; }

    /// <summary>Requests of the last <see cref="RequestWindowCounts.WindowMinutes"/> minutes up to <paramref name="now"/>.</summary>
    RequestWindowCounts ReadRequests(DateTimeOffset now);

    /// <summary><c>null</c> when pronunciation scoring is turned off on this server.</summary>
    PronunciationQueueState? ReadPronunciation();

    /// <summary>Size at which the database plan runs out (<c>SystemMonitoring:DatabaseSizeLimitMb</c>); <c>null</c> when not set.</summary>
    long? DatabaseSizeLimitBytes { get; }
}

/// <param name="Version">Build version without the commit, e.g. <c>1.0.0</c>.</param>
/// <param name="Commit">Git commit the build came from, when the build recorded it.</param>
/// <param name="Environment">Hosting environment name (Development, Production, …).</param>
/// <param name="StartedAt">When this process started.</param>
public sealed record ServerRuntimeInfo(string Version, string? Commit, string Environment, DateTimeOffset StartedAt);

/// <param name="Total">API requests that finished in the window.</param>
/// <param name="ServerErrors">Requests answered with a 5xx status.</param>
/// <param name="Slow">Requests that took longer than the slow limit; streamed AI answers are left out.</param>
/// <param name="RateLimited">Requests refused with 429 because the caller sent too many.</param>
/// <param name="ServerErrorsSinceStart">5xx answers since the process started.</param>
/// <param name="LastServerErrorAt">Latest 5xx answer since the process started.</param>
/// <param name="TopErrorRoutes">Route templates (never the raw path, so no ids or query strings) with the most 5xx answers in the window.</param>
public sealed record RequestWindowCounts(
    int WindowMinutes,
    int Total,
    int ServerErrors,
    int Slow,
    int RateLimited,
    long ServerErrorsSinceStart,
    DateTimeOffset? LastServerErrorAt,
    IReadOnlyList<RouteErrorCount> TopErrorRoutes);

/// <param name="Route">HTTP method and route template, e.g. <c>POST api/assignments/{id}/submit</c>.</param>
public sealed record RouteErrorCount(string Route, int Count);

/// <param name="Waiting">Recordings waiting to be scored.</param>
/// <param name="ServicePaused">The scoring service failed repeatedly, so new recordings are skipped until it recovers.</param>
public sealed record PronunciationQueueState(int Waiting, bool ServicePaused);
