using Helix.Application.Common.Exceptions;

namespace Helix.Application.Features.AiFeedback;

/// <summary>
/// Rejects a second AI generation for the same assignment while one is running in this process,
/// so a double click does not pay for the same Gemini calls twice.
/// <para>
/// Scope: one API instance. Across instances, correctness is still guaranteed by the database
/// (unique (assignment, question) index and the updated_at concurrency token); only the duplicate
/// AI cost is not prevented there.
/// </para>
/// </summary>
public static class ExerciseFeedbackGenerationGate
{
    private static readonly HashSet<long> Running = new();
    private static readonly object Sync = new();

    public static IDisposable Enter(long assignmentId)
    {
        lock (Sync)
        {
            if (!Running.Add(assignmentId))
            {
                throw new ConflictException(
                    "Quá trình sinh AI feedback cho bài tập này đang được xử lý. Vui lòng chờ trong giây lát.");
            }
        }

        return new Lease(assignmentId);
    }

    private sealed class Lease(long assignmentId) : IDisposable
    {
        private int _disposed;

        public void Dispose()
        {
            if (Interlocked.Exchange(ref _disposed, 1) == 1)
            {
                return;
            }

            lock (Sync)
            {
                Running.Remove(assignmentId);
            }
        }
    }
}
