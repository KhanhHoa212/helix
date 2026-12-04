namespace Helix.Application.Contracts.Services;

/// <summary>
/// Whether each background worker of this process is alive: its task still running, and when its loop last
/// went round. Kept in memory, so it covers only the server that answers and starts again after a restart.
/// </summary>
public interface IWorkerHealth
{
    IReadOnlyList<WorkerHealthState> Read();
}

/// <param name="Key">Stable worker key the UI names (<c>email</c>, <c>aiFeedback</c>, …).</param>
/// <param name="Registered">The host runs this worker (settings can leave it out).</param>
/// <param name="Running">Its task has not ended. A worker whose task ended does no more work until the server restarts.</param>
/// <param name="StoppedWith">Exception type that ended the task, when it crashed.</param>
/// <param name="LastLoopAt">When the worker last finished a round, successful or not.</param>
/// <param name="LoopInterval">How long it waits between rounds; <c>null</c> when it only wakes for work.</param>
/// <param name="LastFailureAt">When a round last failed.</param>
/// <param name="LastFailureType">Exception type of that failure (never its message, which can hold personal data).</param>
/// <param name="ConsecutiveFailures">Rounds that failed in a row since the last good one.</param>
public sealed record WorkerHealthState(
    string Key,
    bool Registered,
    bool Running,
    string? StoppedWith,
    DateTimeOffset? LastLoopAt,
    TimeSpan? LoopInterval,
    DateTimeOffset? LastFailureAt,
    string? LastFailureType,
    int ConsecutiveFailures);
