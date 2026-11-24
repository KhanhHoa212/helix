using Helix.Application.Features.AiPractice.DTOs;

namespace Helix.Application.Contracts.Services;

/// <summary>
/// The student's AI context for one AI Speaking call, loaded once and shared by the call's turns.
/// Starting the call loads it in the background (<see cref="Prefetch"/>) while the partner's greeting
/// plays, so the first turn no longer waits on it (about 1.1 s of database reads measured on the dev
/// database). A turn that arrives before the load finishes waits on that same load instead of
/// starting a second one.
/// </summary>
public interface IStudentAiContextCache
{
    /// <summary>Starts loading the context in the background unless it is cached or already loading. Never throws.</summary>
    void Prefetch(long studentId, long sessionId);

    /// <summary>The cached context, the load already in flight, or a new load (a failed prefetch is retried).</summary>
    Task<StudentAiContextSummaryDto> GetAsync(long studentId, long sessionId, CancellationToken cancellationToken);
}
