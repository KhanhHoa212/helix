using System.Diagnostics;
using System.Reflection;
using Helix.Application.Contracts.Services;
using Helix.Infrastructure.Options;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;

namespace Helix.Infrastructure.Services;

/// <summary>
/// Process-wide state for the admin monitoring page. <see cref="RecordRequest"/> is called by the API's request
/// middleware for every finished <c>/api</c> request; the page reads the totals back. Kept in memory on purpose:
/// writing a row per request to the shared database would cost more than the requests themselves.
/// </summary>
public sealed class ServerRuntimeState : IServerRuntimeState
{
    /// <summary>Supabase's free plan stops writes at 500 MB; a host on a bigger plan sets its own limit.</summary>
    public const int DefaultDatabaseSizeLimitMb = 500;

    private readonly RequestHealthWindow _requests = new();
    private readonly IServiceProvider _services;
    private readonly bool _pronunciationEnabled;
    private PronunciationScoringQueue? _pronunciationQueue;
    private PronunciationServiceCircuit? _pronunciationCircuit;

    public ServerRuntimeState(IConfiguration configuration, IHostEnvironment environment, IServiceProvider services)
    {
        _services = services;
        _pronunciationEnabled = configuration.GetValue(
            $"{PronunciationServiceOptions.SectionName}:{nameof(PronunciationServiceOptions.Enabled)}", true);

        var limitMb = configuration.GetValue("SystemMonitoring:DatabaseSizeLimitMb", DefaultDatabaseSizeLimitMb);
        DatabaseSizeLimitBytes = limitMb > 0 ? limitMb * 1024L * 1024L : null;

        var (version, commit) = ReadBuildVersion(Assembly.GetEntryAssembly());
        Info = new ServerRuntimeInfo(version, commit, environment.EnvironmentName, ProcessStartedAt());
    }

    public ServerRuntimeInfo Info { get; }

    public long? DatabaseSizeLimitBytes { get; }

    public void RecordRequest(string? route, int statusCode, TimeSpan elapsed, DateTimeOffset finishedAt,
        bool streamed = false) =>
        _requests.Record(route, statusCode, elapsed, finishedAt, streamed);

    public RequestWindowCounts ReadRequests(DateTimeOffset now) => _requests.Read(now);

    public PronunciationQueueState? ReadPronunciation()
    {
        if (!_pronunciationEnabled) return null;
        // Resolved on first read: the queue is a singleton registered only when scoring is on.
        _pronunciationQueue ??= _services.GetService<PronunciationScoringQueue>();
        _pronunciationCircuit ??= _services.GetService<PronunciationServiceCircuit>();
        if (_pronunciationQueue is null) return null;
        var waiting = _pronunciationQueue.Reader.CanCount ? _pronunciationQueue.Reader.Count : 0;
        return new PronunciationQueueState(waiting, _pronunciationCircuit?.IsOpen ?? false);
    }

    /// <summary>
    /// The SDK writes <c>1.0.0+&lt;commit&gt;</c> into the informational version when it builds from a git checkout,
    /// so the page can tell which commit is deployed without any extra build step.
    /// </summary>
    internal static (string Version, string? Commit) ReadBuildVersion(Assembly? assembly) =>
        ParseBuildVersion(
            assembly?.GetCustomAttribute<AssemblyInformationalVersionAttribute>()?.InformationalVersion,
            assembly?.GetName().Version?.ToString(3));

    internal static (string Version, string? Commit) ParseBuildVersion(string? informational, string? fallback)
    {
        if (string.IsNullOrWhiteSpace(informational)) return (fallback ?? "unknown", null);

        var plus = informational.IndexOf('+');
        if (plus < 0) return (informational, null);
        var commit = informational[(plus + 1)..];
        return (informational[..plus], commit.Length == 0 ? null : commit);
    }

    private static DateTimeOffset ProcessStartedAt()
    {
        try
        {
            using var process = Process.GetCurrentProcess();
            return new DateTimeOffset(process.StartTime.ToUniversalTime(), TimeSpan.Zero);
        }
        catch (Exception exception) when (exception is InvalidOperationException or NotSupportedException
                                              or System.ComponentModel.Win32Exception)
        {
            return DateTimeOffset.UtcNow;
        }
    }
}

/// <summary>
/// Request counts in one-minute buckets over a sliding window. Thread-safe; a lock is enough at this traffic.
/// </summary>
public sealed class RequestHealthWindow
{
    public const int WindowMinutes = 15;
    public static readonly TimeSpan SlowRequest = TimeSpan.FromSeconds(3);
    private const int TopRoutes = 3;

    private readonly object _gate = new();
    private readonly Bucket[] _buckets = Enumerable.Range(0, WindowMinutes).Select(_ => new Bucket()).ToArray();
    private long _serverErrorsSinceStart;
    private DateTimeOffset? _lastServerErrorAt;

    /// <param name="streamed">The answer was streamed while it was written (AI chat); its length is not slowness.</param>
    public void Record(string? route, int statusCode, TimeSpan elapsed, DateTimeOffset finishedAt, bool streamed = false)
    {
        var minute = finishedAt.ToUnixTimeSeconds() / 60;
        lock (_gate)
        {
            var bucket = _buckets[(int)(minute % WindowMinutes)];
            if (bucket.Minute != minute) bucket.Reset(minute);

            bucket.Total++;
            if (!streamed && elapsed > SlowRequest) bucket.Slow++;
            if (statusCode == 429) bucket.RateLimited++;
            if (statusCode >= 500)
            {
                bucket.ServerErrors++;
                _serverErrorsSinceStart++;
                if (_lastServerErrorAt is null || finishedAt > _lastServerErrorAt) _lastServerErrorAt = finishedAt;
                if (route is not null)
                {
                    bucket.ErrorRoutes ??= new Dictionary<string, int>(StringComparer.Ordinal);
                    bucket.ErrorRoutes[route] = bucket.ErrorRoutes.GetValueOrDefault(route) + 1;
                }
            }
        }
    }

    public RequestWindowCounts Read(DateTimeOffset now)
    {
        var current = now.ToUnixTimeSeconds() / 60;
        int total = 0, errors = 0, slow = 0, limited = 0;
        var routes = new Dictionary<string, int>(StringComparer.Ordinal);
        long sinceStart;
        DateTimeOffset? lastError;
        lock (_gate)
        {
            foreach (var bucket in _buckets)
            {
                var age = current - bucket.Minute;
                if (bucket.Minute < 0 || age < 0 || age >= WindowMinutes) continue;
                total += bucket.Total;
                errors += bucket.ServerErrors;
                slow += bucket.Slow;
                limited += bucket.RateLimited;
                if (bucket.ErrorRoutes is null) continue;
                foreach (var (route, count) in bucket.ErrorRoutes)
                    routes[route] = routes.GetValueOrDefault(route) + count;
            }
            sinceStart = _serverErrorsSinceStart;
            lastError = _lastServerErrorAt;
        }

        var top = routes
            .OrderByDescending(pair => pair.Value)
            .ThenBy(pair => pair.Key, StringComparer.Ordinal)
            .Take(TopRoutes)
            .Select(pair => new RouteErrorCount(pair.Key, pair.Value))
            .ToList();
        return new RequestWindowCounts(WindowMinutes, total, errors, slow, limited, sinceStart, lastError, top);
    }

    private sealed class Bucket
    {
        public long Minute = -1;
        public int Total;
        public int ServerErrors;
        public int Slow;
        public int RateLimited;
        public Dictionary<string, int>? ErrorRoutes;

        public void Reset(long minute)
        {
            Minute = minute;
            Total = ServerErrors = Slow = RateLimited = 0;
            ErrorRoutes = null;
        }
    }
}
