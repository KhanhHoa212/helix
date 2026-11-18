using Helix.Application.Contracts.Persistence;
using Helix.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.ChangeTracking;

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
    /// Saves pending changes. Two kinds of collision are resolved by rebuilding this request's change on top of the
    /// data the other request saved, then saving again (up to three tries):
    /// <list type="bullet">
    /// <item>The memory row was changed by another request (only that row conflicted): it is reloaded.</item>
    /// <item>The row did not exist, and another request created it first: the new row is dropped and the
    /// winner's row is loaded.</item>
    /// </list>
    /// <paramref name="reapply"/> must be safe to run on the original and on a reloaded row, and must set
    /// <c>UpdatedAt</c> (the concurrency token). Any other failure propagates unchanged.
    /// </summary>
    public static Task SaveAsync(
        IApplicationDbContext context,
        StudentAiMemory memory,
        Action<StudentAiMemory> reapply,
        CancellationToken cancellationToken) =>
        SaveAsync(context, memory, reapply, static (entry, token) => entry.ReloadAsync(token), cancellationToken);

    /// <param name="reload">Reloads a conflicted entry from the database (a seam so tests need no database).</param>
    internal static async Task SaveAsync(
        IApplicationDbContext context,
        StudentAiMemory memory,
        Action<StudentAiMemory> reapply,
        Func<EntityEntry, CancellationToken, Task> reload,
        CancellationToken cancellationToken)
    {
        var row = memory;
        for (var attempt = 1; ; attempt++)
        {
            try
            {
                await context.SaveChangesAsync(cancellationToken);
                return;
            }
            catch (DbUpdateConcurrencyException ex)
                when (attempt < MaxAttempts && ex.Entries.Count > 0 && ex.Entries.All(e => ReferenceEquals(e.Entity, row)))
            {
                foreach (var entry in ex.Entries) await reload(entry, cancellationToken);
                reapply(row);
            }
            catch (DbUpdateException ex)
                when (attempt < MaxAttempts && ex is not DbUpdateConcurrencyException && row.Id == 0)
            {
                // A row that has no id yet was being created. If the student now has a row, another request created
                // it first (the student id is unique), so apply this change to that row instead of failing.
                var winner = await context.StudentAiMemories
                    .FirstOrDefaultAsync(m => m.StudentId == row.StudentId, cancellationToken);
                if (winner is null) throw;

                context.StudentAiMemories.Remove(row); // an unsaved row is only detached
                row = winner;
                reapply(row);
            }
        }
    }
}
