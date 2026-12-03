using System.Diagnostics;
using System.Net;
using System.Text.RegularExpressions;
using Helix.Application.Contracts.Services;
using Helix.Infrastructure.Options;
using Microsoft.Extensions.Options;

namespace Helix.Infrastructure.Services;

/// <summary>
/// Gemini calls in one-minute buckets over the last hour, plus totals since start. Fed by
/// <see cref="AiProviderTrafficHandler"/>; only the outcome, the duration and the model name are kept.
/// </summary>
public sealed partial class AiProviderTraffic(IOptions<GeminiOptions> options, IDateTimeService clock) : IAiProviderTraffic
{
    public const int WindowMinutes = 60;
    public const string Quota = "quota";
    public const string Auth = "auth";
    public const string Rejected = "rejected";
    public const string Unavailable = "unavailable";
    public const string Timeout = "timeout";
    private const int TopModels = 4;

    private readonly object _gate = new();
    private readonly Bucket[] _buckets = Enumerable.Range(0, WindowMinutes).Select(_ => new Bucket()).ToArray();
    private long _callsSinceStart;
    private long _failuresSinceStart;
    private DateTimeOffset? _lastSuccessAt;
    private DateTimeOffset? _lastFailureAt;
    private string? _lastFailureKind;
    private int _consecutiveFailures;

    public bool Configured { get; } =
        !string.IsNullOrWhiteSpace(options.Value.ApiKey) || !string.IsNullOrWhiteSpace(options.Value.FeedbackApiKey);

    /// <summary>The failure kind of an answer, or <c>null</c> when it succeeded.</summary>
    public static string? KindOf(HttpStatusCode status) => (int)status switch
    {
        < 400 => null,
        429 => Quota,
        401 or 403 => Auth,
        < 500 => Rejected,
        _ => Unavailable,
    };

    /// <summary>The model from <c>…/models/{model}:generateContent</c>; never the rest of the address, which can carry the key.</summary>
    public static string? ModelOf(Uri? uri)
    {
        if (uri is null) return null;
        var match = ModelPattern().Match(uri.AbsolutePath);
        return match.Success ? Uri.UnescapeDataString(match.Groups[1].Value) : null;
    }

    public void Record(string? model, string? failureKind, TimeSpan elapsed)
    {
        var now = Now();
        var minute = now.ToUnixTimeSeconds() / 60;
        lock (_gate)
        {
            var bucket = _buckets[(int)(minute % WindowMinutes)];
            if (bucket.Minute != minute) bucket.Reset(minute);

            bucket.Calls++;
            _callsSinceStart++;
            if (failureKind is null)
            {
                bucket.SuccessMs += (long)elapsed.TotalMilliseconds;
                bucket.Successes++;
                _lastSuccessAt = now;
                _consecutiveFailures = 0;
            }
            else
            {
                bucket.Failures++;
                bucket.ByKind[failureKind] = bucket.ByKind.GetValueOrDefault(failureKind) + 1;
                _failuresSinceStart++;
                _lastFailureAt = now;
                _lastFailureKind = failureKind;
                _consecutiveFailures++;
            }

            if (model is null) return;
            var counts = bucket.ByModel.GetValueOrDefault(model);
            bucket.ByModel[model] = (counts.Calls + 1, counts.Failures + (failureKind is null ? 0 : 1));
        }
    }

    public AiTrafficSnapshot Read(DateTimeOffset now)
    {
        var current = now.ToUnixTimeSeconds() / 60;
        int calls = 0, failures = 0, successes = 0;
        long successMs = 0;
        var kinds = new Dictionary<string, int>(StringComparer.Ordinal);
        var models = new Dictionary<string, (int Calls, int Failures)>(StringComparer.Ordinal);
        lock (_gate)
        {
            foreach (var bucket in _buckets)
            {
                var age = current - bucket.Minute;
                if (bucket.Minute < 0 || age < 0 || age >= WindowMinutes) continue;
                calls += bucket.Calls;
                failures += bucket.Failures;
                successes += bucket.Successes;
                successMs += bucket.SuccessMs;
                foreach (var (kind, count) in bucket.ByKind) kinds[kind] = kinds.GetValueOrDefault(kind) + count;
                foreach (var (model, count) in bucket.ByModel)
                {
                    var sum = models.GetValueOrDefault(model);
                    models[model] = (sum.Calls + count.Calls, sum.Failures + count.Failures);
                }
            }

            return new AiTrafficSnapshot(
                WindowMinutes, calls, failures,
                kinds.GetValueOrDefault(Quota), kinds.GetValueOrDefault(Auth), kinds.GetValueOrDefault(Rejected),
                kinds.GetValueOrDefault(Unavailable), kinds.GetValueOrDefault(Timeout),
                successes > 0 ? (int)(successMs / successes) : null,
                _callsSinceStart, _failuresSinceStart, _lastSuccessAt, _lastFailureAt, _lastFailureKind,
                _consecutiveFailures,
                models.OrderByDescending(pair => pair.Value.Calls)
                    .ThenBy(pair => pair.Key, StringComparer.Ordinal)
                    .Take(TopModels)
                    .Select(pair => new AiModelCount(pair.Key, pair.Value.Calls, pair.Value.Failures))
                    .ToList());
        }
    }

    private DateTimeOffset Now() => new(DateTime.SpecifyKind(clock.UtcNow, DateTimeKind.Utc));

    [GeneratedRegex(@"/models/([^/:]+)", RegexOptions.CultureInvariant)]
    private static partial Regex ModelPattern();

    private sealed class Bucket
    {
        public long Minute = -1;
        public int Calls;
        public int Failures;
        public int Successes;
        public long SuccessMs;
        public readonly Dictionary<string, int> ByKind = new(StringComparer.Ordinal);
        public readonly Dictionary<string, (int Calls, int Failures)> ByModel = new(StringComparer.Ordinal);

        public void Reset(long minute)
        {
            Minute = minute;
            Calls = Failures = Successes = 0;
            SuccessMs = 0;
            ByKind.Clear();
            ByModel.Clear();
        }
    }
}

/// <summary>
/// Added to every <see cref="HttpClient"/> the app creates, it times the calls that go to Gemini and lets every
/// other host pass untouched. Nothing about the request is stored except its outcome and the model name.
/// </summary>
public sealed class AiProviderTrafficHandler(AiProviderTraffic traffic) : DelegatingHandler
{
    public const string GeminiHost = "generativelanguage.googleapis.com";

    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        if (!string.Equals(request.RequestUri?.Host, GeminiHost, StringComparison.OrdinalIgnoreCase))
            return await base.SendAsync(request, cancellationToken);

        var started = Stopwatch.GetTimestamp();
        var model = AiProviderTraffic.ModelOf(request.RequestUri);
        try
        {
            var response = await base.SendAsync(request, cancellationToken);
            traffic.Record(model, AiProviderTraffic.KindOf(response.StatusCode), Stopwatch.GetElapsedTime(started));
            return response;
        }
        catch (HttpRequestException)
        {
            traffic.Record(model, AiProviderTraffic.Timeout, Stopwatch.GetElapsedTime(started));
            throw;
        }
        catch (OperationCanceledException)
        {
            // The client's timeout and a caller that gave up look the same from here; both mean no answer came.
            traffic.Record(model, AiProviderTraffic.Timeout, Stopwatch.GetElapsedTime(started));
            throw;
        }
    }
}
