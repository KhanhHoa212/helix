using Helix.Application.Contracts.Persistence;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.HopeSchool;

/// <summary>
/// Single definition of "a Hope School student" shared by every Hope School read.
/// Every student in HELIX is a Hope School student: any account with
/// <see cref="UserRole.Student"/> whose status is not <see cref="UserStatus.Pending"/>
/// counts, however it was created (Hope School import, Admin bulk import, or created
/// directly by an Admin), with or without import rows. Inactive students stay included.
/// Pending students never count: they are either awaiting the coordinator's review of a
/// Hope School list (see <see cref="AwaitingReviewStudentIds"/>) or invited but not yet
/// activated. All Hope School accounts share this dataset regardless of who submitted
/// each batch. <see cref="AcceptedRows"/> is kept only for the import history itself
/// (latest list, a student's import rows, import-review guards).
/// </summary>
public static class HopeSchoolStudentScope
{
    public static IQueryable<ImportBatchRow> AcceptedRows(IApplicationDbContext context) =>
        context.ImportBatchRows.AsNoTracking()
            .Where(r => r.ReviewStatus == ImportRowReviewStatus.Accepted
                && r.ImportBatch.Status == ImportBatchStatus.Approved
                && (r.CreatedUserId != null || r.MatchedUserId != null));

    public static IQueryable<long> StudentIds(IApplicationDbContext context) =>
        context.Users.AsNoTracking()
            .Where(u => u.Role == UserRole.Student && u.Status != UserStatus.Pending)
            .Select(u => u.Id);

    /// <summary>
    /// Students whose import rows are still waiting for the coordinator's decision.
    /// </summary>
    public static IQueryable<long> AwaitingReviewStudentIds(IApplicationDbContext context) =>
        context.ImportBatchRows.AsNoTracking()
            .Where(r => r.ReviewStatus == ImportRowReviewStatus.Pending
                && r.ImportBatch.Status == ImportBatchStatus.Pending
                && (r.CreatedUserId != null || r.MatchedUserId != null))
            .Select(r => (r.CreatedUserId ?? r.MatchedUserId)!.Value)
            .Distinct();
}
