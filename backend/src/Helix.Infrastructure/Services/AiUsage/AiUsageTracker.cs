using Helix.Application.Contracts.Services;
using Helix.Domain.Enums;

namespace Helix.Infrastructure.Services.AiUsage;

/// <summary>Starts a usage scope around one AI operation.</summary>
public interface IAiUsageTracker
{
    AiUsageScope Begin(AiFeature feature, CancellationToken cancellationToken);
}

/// <summary>Resolves the current user (null outside an HTTP request) and the clock once, then hands out scopes.</summary>
public sealed class AiUsageTracker(AiUsageQueue queue, ICurrentUserService currentUser, IDateTimeService clock)
    : IAiUsageTracker, IAiOperationTracker
{
    public AiUsageScope Begin(AiFeature feature, CancellationToken cancellationToken)
    {
        long? userId = long.TryParse(currentUser.UserId, out var id) ? id : null;

        // Same feature already open in this flow (e.g. an assistant turn calling agent, interpreter and reply writer):
        // join it. The joined scope records and enqueues nothing and does not replace Current, so requests and
        // streamed tokens keep reporting into the outer scope, which produces the single event.
        if (AiUsageScope.Current is { } current && current.Feature == feature)
            return new AiUsageScope(feature, userId, cancellationToken, queue: null, () => clock.UtcNow, publish: false);

        return new AiUsageScope(feature, userId, cancellationToken, queue, () => clock.UtcNow, publish: true);
    }

    IAiOperation IAiOperationTracker.Begin(AiFeature feature, CancellationToken cancellationToken) =>
        Begin(feature, cancellationToken);
}

/// <summary>Tracks nothing and enqueues nothing; the default when a service is built without a tracker.</summary>
public sealed class NullAiUsageTracker : IAiUsageTracker
{
    public static NullAiUsageTracker Instance { get; } = new();

    public AiUsageScope Begin(AiFeature feature, CancellationToken cancellationToken) =>
        new(feature, null, cancellationToken, queue: null, () => DateTime.UtcNow, publish: false);
}

public static class AiUsageTrackerExtensions
{
    /// <summary>
    /// Runs <paramref name="operation"/> inside a usage scope. A throw marks the scope failed and is rethrown unchanged;
    /// a result is a success unless <paramref name="isFailure"/> says otherwise.
    /// </summary>
    public static async Task<T> TrackAsync<T>(
        this IAiUsageTracker tracker, AiFeature feature, CancellationToken cancellationToken,
        Func<Task<T>> operation, Func<T, bool>? isFailure = null, Func<T, string?>? errorCode = null)
    {
        using var scope = tracker.Begin(feature, cancellationToken);
        try
        {
            var result = await operation();
            if (isFailure?.Invoke(result) == true) scope.Failed(errorCode?.Invoke(result));
            else scope.Succeeded();
            return result;
        }
        catch (Exception exception)
        {
            scope.Failed(exception);
            throw;
        }
    }
}
