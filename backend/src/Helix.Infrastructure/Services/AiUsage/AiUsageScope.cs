using System.Diagnostics;
using Helix.Application.Features.Classes.Common;
using Helix.Domain.Common;
using Helix.Domain.Entities;
using Helix.Domain.Enums;

namespace Helix.Infrastructure.Services.AiUsage;

/// <summary>
/// Collects what one AI operation cost (requests, tokens, model, outcome) and enqueues exactly one content-free
/// <see cref="AiUsageEvent"/> on <see cref="Dispose"/>. Thread-safe: hedged and parallel requests report into it.
/// Every call after <see cref="Dispose"/> is ignored.
/// </summary>
public sealed class AiUsageScope : Helix.Application.Contracts.Services.IAiOperation
{
    private static readonly AsyncLocal<AiUsageScope?> CurrentScope = new();

    private readonly object _gate = new();
    private readonly AiFeature _feature;
    private readonly long? _userId;
    private readonly CancellationToken _callerToken;
    private readonly AiUsageQueue? _queue;
    private readonly Func<DateTime> _utcNow;
    private readonly Stopwatch _stopwatch = Stopwatch.StartNew();
    private readonly AiUsageScope? _previous;
    private readonly bool _publish;
    private readonly HashSet<string> _models = new(StringComparer.Ordinal);

    private bool _disposed;
    private int _requests;
    private string? _lastModel;
    private string? _lastSuccessfulModel;
    private LastRequest? _last;
    private long _input, _output, _thinking;
    private bool _hasTokens;
    private AiUsageOutcome? _marked;
    private string? _serviceCode;
    private Exception? _exception;

    internal AiUsageScope(
        AiFeature feature, long? userId, CancellationToken callerToken,
        AiUsageQueue? queue, Func<DateTime> utcNow, bool publish)
    {
        _feature = feature;
        _userId = userId;
        _callerToken = callerToken;
        _queue = queue;
        _utcNow = utcNow;
        _publish = publish;
        if (publish)
        {
            _previous = CurrentScope.Value;
            CurrentScope.Value = this;
        }
    }

    /// <summary>The scope of the operation running in this async flow, or null.</summary>
    internal static AiUsageScope? Current => CurrentScope.Value;

    internal AiFeature Feature => _feature;

    /// <summary>A provider request is being sent. Counted now, so a hedge loser cancelled later still counts.</summary>
    public void RequestStarted(string? model)
    {
        lock (_gate)
        {
            if (_disposed) return;
            _requests++;
            Note(model);
            if (model is not null) _lastModel = model;
        }
    }

    /// <summary>A provider request completed (any way). Updates the last-request state; does not change the count.</summary>
    public void RecordRequest(string? model, int? statusCode, AiRequestFailure failure, bool isDailyQuota)
    {
        lock (_gate)
        {
            if (_disposed) return;
            Note(model);
            if (model is not null) _lastModel = model;
            var last = new LastRequest(statusCode, failure, isDailyQuota);
            // A cancelled hedge loser must not hide the request that actually answered.
            if (failure == AiRequestFailure.Canceled && _last is { Succeeded: true }) return;
            _last = last;
            if (last.Succeeded && model is not null) _lastSuccessfulModel = model;
        }
    }

    /// <summary>Adds the usage the provider reported for one response. Nulls are ignored.</summary>
    public void AddTokens(int? input, int? output, int? thinking)
    {
        if (input is null && output is null && thinking is null) return;
        lock (_gate)
        {
            if (_disposed) return;
            _hasTokens = true;
            _input += input ?? 0;
            _output += output ?? 0;
            _thinking += thinking ?? 0;
        }
    }

    public void Succeeded()
    {
        lock (_gate)
        {
            if (_disposed) return;
            _marked = AiUsageOutcome.Succeeded;
            _serviceCode = null;
            _exception = null;
        }
    }

    /// <summary>Marks failure; <paramref name="errorCode"/> may be a service's own code (mapped on dispose).</summary>
    public void Failed(string? errorCode = null)
    {
        lock (_gate)
        {
            if (_disposed) return;
            _marked = AiUsageOutcome.Failed;
            _serviceCode = errorCode;
            _exception = null;
        }
    }

    public void Failed(Exception exception)
    {
        lock (_gate)
        {
            if (_disposed) return;
            _marked = AiUsageOutcome.Failed;
            _serviceCode = null;
            _exception = exception;
        }
    }

    public void Dispose()
    {
        AiUsageEvent? usageEvent;
        lock (_gate)
        {
            if (_disposed) return;
            _disposed = true;
            usageEvent = Build();
        }

        if (_publish) CurrentScope.Value = _previous;
        if (usageEvent is not null) _queue?.TryEnqueue(usageEvent);
    }

    private void Note(string? model)
    {
        if (!string.IsNullOrEmpty(model)) _models.Add(model);
    }

    /// <summary>Null when nothing reached a provider and the operation did not fail: that is not AI usage.</summary>
    private AiUsageEvent? Build()
    {
        var callerCanceled = _callerToken.IsCancellationRequested;
        // A recorded success stays a success even if the caller cancels just before dispose.
        var outcome = _marked == AiUsageOutcome.Succeeded ? AiUsageOutcome.Succeeded
            : callerCanceled ? AiUsageOutcome.Canceled
            : _marked ?? AiUsageOutcome.Failed;
        if (_requests == 0 && outcome != AiUsageOutcome.Failed) return null;
        var now = _utcNow();
        return new AiUsageEvent
        {
            Feature = _feature,
            OccurredAt = new DateTimeOffset(now, TimeSpan.Zero),
            LocalDay = AcademicDeliveryPolicy.LocalTime(now).Date,
            UserId = _userId,
            Outcome = outcome,
            ErrorCode = outcome == AiUsageOutcome.Failed
                ? AiUsageErrors.Classify(_serviceCode, _exception, callerCanceled, _last, _requests)
                : null,
            Model = _lastSuccessfulModel ?? _lastModel,
            Requests = (short)Math.Min(_requests, short.MaxValue),
            UsedFallbackModel = _models.Count > 1,
            InputTokens = _hasTokens ? ClampToInt(_input) : null,
            OutputTokens = _hasTokens ? ClampToInt(_output) : null,
            ThinkingTokens = _hasTokens ? ClampToInt(_thinking) : null,
            LatencyMs = (int)Math.Min(_stopwatch.ElapsedMilliseconds, int.MaxValue)
        };
    }

    private static int ClampToInt(long value) => (int)Math.Min(value, int.MaxValue);
}
