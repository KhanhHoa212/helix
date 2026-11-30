using Helix.Application.Contracts.Persistence;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.StudentImports;

/// <summary>
/// Removes the Pending accounts that a student import created for rows that were then rejected or
/// cancelled. Decided exception to "business data is not hard-deleted" (BR-41): these accounts were
/// never accepted, activated or used. The caller holds the user row locks and saves in the same
/// transaction as the review or cancel.
/// </summary>
internal static class UnusedImportAccountCleanup
{
    /// <summary>
    /// Deletes each candidate user that is still a never-activated Pending Student and is not
    /// referenced by anything else. Import rows that point at a deleted user are detached first
    /// (the row keeps name, email and phone as the historical record). Returns the number removed.
    /// </summary>
    public static async Task<int> RemoveAsync(
        IApplicationDbContext context,
        ImportBatch batch,
        IReadOnlyCollection<long> candidateUserIds,
        CancellationToken cancellationToken)
    {
        if (candidateUserIds.Count == 0)
            return 0;

        var candidateArray = candidateUserIds.Distinct().ToArray();
        var users = await context.Users
            .Where(user => candidateArray.Contains(user.Id)
                && user.Status == UserStatus.Pending
                && user.PasswordHash == null
                && user.GoogleId == null
                && user.Role == UserRole.Student)
            .ToListAsync(cancellationToken);

        // The query ran against stored values; re-check the tracked state (an accepted row of this
        // batch has already moved its user to Active in memory).
        var eligible = users
            .Where(user => user.Status == UserStatus.Pending && user.PasswordHash == null && user.GoogleId == null)
            .Select(user => user.Id)
            .ToHashSet();

        // Rows of this batch that are still Pending or Accepted keep their user.
        foreach (var row in batch.Rows.Where(IsLive))
        {
            if (row.CreatedUserId is { } created) eligible.Remove(created);
            if (row.MatchedUserId is { } matched) eligible.Remove(matched);
        }

        if (eligible.Count == 0)
            return 0;

        // Rows of other batches: a Pending or Accepted row keeps the user (for example a second
        // pending list that matched this account); any other row is only history.
        var eligibleNullable = eligible.Select(id => (long?)id).ToArray();
        var otherRows = await context.ImportBatchRows
            .Where(row => row.ImportBatchId != batch.Id
                && (eligibleNullable.Contains(row.CreatedUserId) || eligibleNullable.Contains(row.MatchedUserId)))
            .ToListAsync(cancellationToken);
        foreach (var row in otherRows.Where(IsLive))
        {
            if (row.CreatedUserId is { } created) eligible.Remove(created);
            if (row.MatchedUserId is { } matched) eligible.Remove(matched);
        }

        if (eligible.Count == 0)
            return 0;

        // Anything else that holds a foreign key to a student keeps the account. Tables with
        // ON DELETE CASCADE (notifications, refresh tokens, learning profile, AI memory, dolphin,
        // vocabulary and similar student-owned rows) are disposable for a never-activated account
        // and are removed by the database.
        var ids = eligible.ToArray();
        var idsNullable = ids.Select(id => (long?)id).ToArray();
        var referenced = new HashSet<long>();
        referenced.UnionWith(await context.Enrollments.Where(x => ids.Contains(x.StudentId)).Select(x => x.StudentId).Distinct().ToListAsync(cancellationToken));
        referenced.UnionWith(await context.Submissions.Where(x => ids.Contains(x.StudentId)).Select(x => x.StudentId).Distinct().ToListAsync(cancellationToken));
        referenced.UnionWith(await context.AttendanceRecords.Where(x => ids.Contains(x.StudentId)).Select(x => x.StudentId).Distinct().ToListAsync(cancellationToken));
        referenced.UnionWith(await context.AssessmentAttempts.Where(x => ids.Contains(x.StudentId)).Select(x => x.StudentId).Distinct().ToListAsync(cancellationToken));
        referenced.UnionWith(await context.AssessmentResults.Where(x => ids.Contains(x.StudentId)).Select(x => x.StudentId).Distinct().ToListAsync(cancellationToken));
        referenced.UnionWith(await context.ExerciseResponseDrafts.Where(x => ids.Contains(x.StudentId)).Select(x => x.StudentId).Distinct().ToListAsync(cancellationToken));
        referenced.UnionWith(await context.DictationGameAttempts.Where(x => ids.Contains(x.StudentId)).Select(x => x.StudentId).Distinct().ToListAsync(cancellationToken));
        referenced.UnionWith(await context.StudentContentExposures.Where(x => ids.Contains(x.StudentId)).Select(x => x.StudentId).Distinct().ToListAsync(cancellationToken));
        referenced.UnionWith(await context.LearningEvidenceLedger.Where(x => ids.Contains(x.StudentId)).Select(x => x.StudentId).Distinct().ToListAsync(cancellationToken));
        // A report or a session cannot exist without signing in, but their foreign keys are RESTRICT, so they are checked like the rest.
        if (await context.HasSelfStudySchemaAsync(cancellationToken))
        {
            referenced.UnionWith(await context.SelfStudySessions.Where(x => ids.Contains(x.StudentId)).Select(x => x.StudentId).Distinct().ToListAsync(cancellationToken));
        }
        referenced.UnionWith(await context.StudentLearningPlans.Where(x => ids.Contains(x.StudentId)).Select(x => x.StudentId).Distinct().ToListAsync(cancellationToken));
        referenced.UnionWith(await context.StudySessions.Where(x => ids.Contains(x.StudentId)).Select(x => x.StudentId).Distinct().ToListAsync(cancellationToken));
        referenced.UnionWith(await context.GradeComments.Where(x => ids.Contains(x.UserId)).Select(x => x.UserId).Distinct().ToListAsync(cancellationToken));
        referenced.UnionWith((await context.AttendanceExports.Where(x => idsNullable.Contains(x.StudentId)).Select(x => x.StudentId).Distinct().ToListAsync(cancellationToken))
            .Where(id => id.HasValue).Select(id => id!.Value));
        referenced.UnionWith((await context.PracticeDecks.Where(x => idsNullable.Contains(x.OwnerStudentId)).Select(x => x.OwnerStudentId).Distinct().ToListAsync(cancellationToken))
            .Where(id => id.HasValue).Select(id => id!.Value));
        eligible.ExceptWith(referenced);

        if (eligible.Count == 0)
            return 0;

        // Import rows keep their history but must stop pointing at the account (the foreign keys
        // are RESTRICT and the account is about to disappear).
        foreach (var row in batch.Rows.Concat(otherRows).Distinct())
        {
            if (row.CreatedUserId is { } created && eligible.Contains(created))
            {
                row.CreatedUserId = null;
                row.CreatedUser = null;
            }
            if (row.MatchedUserId is { } matched && eligible.Contains(matched))
            {
                row.MatchedUserId = null;
                row.MatchedUser = null;
            }
        }

        var removed = users.Where(user => eligible.Contains(user.Id)).ToList();
        foreach (var user in removed)
            context.Users.Remove(user);
        return removed.Count;
    }

    public static string RemovedSuffix(int removed) => removed > 0 ? $"; {removed} pending accounts removed" : string.Empty;

    private static bool IsLive(ImportBatchRow row) =>
        row.ReviewStatus is ImportRowReviewStatus.Pending or ImportRowReviewStatus.Accepted;
}
