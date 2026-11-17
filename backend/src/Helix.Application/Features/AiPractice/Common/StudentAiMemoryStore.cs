using Helix.Application.Contracts.Persistence;
using Helix.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.AiPractice.Common;

/// <summary>
/// Writes to a student's <see cref="StudentAiMemory"/> row. Reading the AI context no longer creates the row, so
/// the first write creates it, and several writers (a speaking turn, a session summary, a workout, a Fix it drill)
/// can finish close together, so a conflicting save is reloaded and re-applied instead of failing the request.
/// </summary>
public static class StudentAiMemoryStore
{
    private const int MaxAttempts = 3;

    /// <summary>Loads the student's memory row, or adds a new default one (saved by the caller's save).</summary>
    public static async Task<StudentAiMemory> GetOrCreateAsync(
        IApplicationDbContext context,
        long studentId,
        DateTimeOffset now,
        CancellationToken cancellationToken)
    {
        var memory = await context.StudentAiMemories
            .FirstOrDefaultAsync(m => m.StudentId == studentId, cancellationToken);
        if (memory is not null) return memory;

        memory = new StudentAiMemory { StudentId = studentId, CreatedAt = now, UpdatedAt = now };
        context.StudentAiMemories.Add(memory);
        return memory;
    }

    /// <summary>
    /// Saves pending changes. When only the memory row conflicted (another request changed it first), the row is
    /// reloaded and <paramref name="reapply"/> rebuilds this request's change on top of the fresh data, then the
    /// save runs again. <paramref name="reapply"/> must be safe to run on the original and on a reloaded row, and
    /// must set <c>UpdatedAt</c> (the concurrency token).
    /// </summary>
    public static async Task SaveAsync(
        IApplicationDbContext context,
        StudentAiMemory memory,
        Action<StudentAiMemory> reapply,
        CancellationToken cancellationToken)
    {
        for (var attempt = 1; ; attempt++)
        {
            try
            {
                await context.SaveChangesAsync(cancellationToken);
                return;
            }
            catch (DbUpdateConcurrencyException ex)
                when (attempt < MaxAttempts && ex.Entries.Count > 0 && ex.Entries.All(e => ReferenceEquals(e.Entity, memory)))
            {
                foreach (var entry in ex.Entries) await entry.ReloadAsync(cancellationToken);
                reapply(memory);
            }
        }
    }
}
