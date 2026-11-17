using Helix.Application.Contracts.Services;
using Helix.Infrastructure.Options;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace Helix.Infrastructure.Services;

/// <summary>
/// Shared (singleton) circuit breaker for pronunciation-service. When the service is down or hung,
/// scoring is skipped for a while instead of every turn waiting on connect/timeouts:
///
///   closed ──failure──► open (60s, doubling to 5 min) ──cooldown over──► half-open (one probe)
///     ▲                                                                     │ success
///     └─────────────────────────────────────────────────────────────────────┘
///
/// Only service faults count (connection refused, timeout, 5xx). A 4xx means the audio or text
/// was rejected, which says nothing about the service's health.
/// </summary>
public sealed class PronunciationServiceCircuit
{
    private readonly object _gate = new();
    private readonly IDateTimeService _clock;
    private readonly PronunciationServiceOptions _options;
    private readonly ILogger<PronunciationServiceCircuit> _logger;

    private int _consecutiveFailures;
    private DateTime? _openUntilUtc;
    private bool _probeInFlight;

    public PronunciationServiceCircuit(
        IDateTimeService clock,
        IOptions<PronunciationServiceOptions> options,
        ILogger<PronunciationServiceCircuit> logger)
    {
        _clock = clock;
        _options = options.Value;
        _logger = logger;
    }

    /// <summary>True while scoring is paused (cheap check, no side effects).</summary>
    public bool IsOpen
    {
        get
        {
            lock (_gate)
            {
                return _openUntilUtc is { } until && _clock.UtcNow < until;
            }
        }
    }

    /// <summary>
    /// Whether a request may be sent now. After the cooldown exactly one caller gets through
    /// (the half-open probe); others keep skipping until that probe reports back.
    /// </summary>
    public bool TryAcquire()
    {
        lock (_gate)
        {
            if (_openUntilUtc is null)
                return true;

            if (_clock.UtcNow < _openUntilUtc || _probeInFlight)
                return false;

            _probeInFlight = true;
            return true;
        }
    }

    public void RecordSuccess()
    {
        lock (_gate)
        {
            if (_openUntilUtc is not null)
                _logger.LogInformation("Pronunciation service is reachable again; scoring resumed.");

            _consecutiveFailures = 0;
            _openUntilUtc = null;
            _probeInFlight = false;
        }
    }

    public void RecordFailure(string reason)
    {
        lock (_gate)
        {
            _consecutiveFailures++;
            _probeInFlight = false;

            var baseSeconds = Math.Max(1, _options.CircuitBreakSeconds);
            var maxSeconds = Math.Max(baseSeconds, _options.MaxCircuitBreakSeconds);
            var exponent = Math.Min(_consecutiveFailures - 1, 10);
            var pauseSeconds = Math.Min(maxSeconds, baseSeconds * Math.Pow(2, exponent));

            _openUntilUtc = _clock.UtcNow.AddSeconds(pauseSeconds);
            _logger.LogWarning(
                "Pronunciation service failed ({Reason}); skipping scoring for {Seconds}s (failure #{Count}).",
                reason,
                pauseSeconds,
                _consecutiveFailures);
        }
    }

    /// <summary>A request that ended without telling us anything about health (e.g. 4xx): free the probe slot.</summary>
    public void RecordNeutral()
    {
        lock (_gate)
        {
            _probeInFlight = false;
        }
    }
}
