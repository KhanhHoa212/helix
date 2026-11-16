namespace Helix.Application.Contracts.Services;

/// <summary>Audio of one spoken turn waiting for GOP scoring.</summary>
public sealed record PronunciationScoringJob(
    long SessionId,
    long TurnId,
    byte[] AudioBytes,
    string FileName,
    string ContentType,
    string ReferenceText);

/// <summary>
/// Scores spoken turns with pronunciation-service off the request path, so the AI reply
/// is not held up by acoustic scoring. Best-effort and in-memory: jobs are lost on restart.
/// </summary>
public interface IPronunciationScoringQueue
{
    void Enqueue(PronunciationScoringJob job);

    /// <summary>
    /// Waits until every queued job of the session has finished, or the timeout elapses.
    /// Used before building the session report so it includes the acoustic scores.
    /// </summary>
    Task WaitForSessionAsync(long sessionId, TimeSpan timeout, CancellationToken cancellationToken = default);
}
