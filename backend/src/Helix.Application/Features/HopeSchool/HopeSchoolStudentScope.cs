using Helix.Application.Contracts.Persistence;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.HopeSchool;

/// <summary>
/// Single definition of "a Hope School student" shared by every Hope School read.
/// A student counts once the coordinator accepted at least one of their import rows:
/// new accounts (<see cref="ImportBatchRow.CreatedUserId"/>) and existing accounts
/// re-imported by Hope School (<see cref="ImportBatchRow.MatchedUserId"/>) alike.
/// Rejected, skipped, cancelled, and still-pending rows never count.
/// All Hope School accounts share this dataset regardless of who submitted each batch.
/// </summary>
public static class HopeSchoolStudentScope
{
    public static IQueryable<ImportBatchRow> AcceptedRows(IApplicationDbContext context) =>
        context.ImportBatchRows.AsNoTracking()
            .Where(r => r.ReviewStatus == ImportRowReviewStatus.Accepted
                && r.ImportBatch.Status == ImportBatchStatus.Approved
                && (r.CreatedUserId != null || r.MatchedUserId != null));

    public static IQueryable<long> StudentIds(IApplicationDbContext context) =>
        AcceptedRows(context)
            .Select(r => (r.CreatedUserId ?? r.MatchedUserId)!.Value)
            .Distinct();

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
