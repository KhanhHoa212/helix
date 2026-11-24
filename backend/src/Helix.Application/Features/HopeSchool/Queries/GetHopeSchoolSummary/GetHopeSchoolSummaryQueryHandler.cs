using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.HopeSchool.DTOs;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.HopeSchool.Queries.GetHopeSchoolSummary;

public class GetHopeSchoolSummaryQueryHandler(
    IApplicationDbContext context,
    ICurrentUserService currentUser) : IRequestHandler<GetHopeSchoolSummaryQuery, HopeSchoolSummaryDto>
{
    public async Task<HopeSchoolSummaryDto> Handle(GetHopeSchoolSummaryQuery request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(context, currentUser, cancellationToken);

        if (actor.Role != UserRole.HopeSchoolRepresentative
            && actor.Role != UserRole.Coordinator
            && actor.Role != UserRole.Admin)
        {
            throw new ForbiddenAccessException("Only Hope School Representatives, Coordinators, or Admins can view this summary.", "HOPE_WORKSPACE_FORBIDDEN");
        }

        // Hope School students: every non-pending student account (see HopeSchoolStudentScope). All Hope School
        // accounts share one dataset, so every representative sees the same metrics.
        var scopedBatches = context.ImportBatches.AsNoTracking();

        // Student IDs stay a server-side subquery: no ID list is loaded into memory
        // or sent back to PostgreSQL as a large IN (...) parameter.
        var scopedIds = HopeSchoolStudentScope.StudentIds(context);
        // "Placed" and class counts only consider classes Hope School may open.
        var visibleClassIds = HopeSchoolClassAccess.VisibleClassIds(context);
        var totalImported = await scopedIds.CountAsync(cancellationToken);

        int activeCount = 0;
        int assignedCount = 0;

        // Students imported and still waiting for the coordinator's review decision.
        var awaitingReviewCount = await HopeSchoolStudentScope.AwaitingReviewStudentIds(context)
            .CountAsync(cancellationToken);

        if (totalImported > 0)
        {
            activeCount = await context.Users.AsNoTracking()
                .CountAsync(u => scopedIds.Contains(u.Id) && u.Status == UserStatus.Active, cancellationToken);

            // Students with active enrollment
            assignedCount = await context.Enrollments.AsNoTracking()
                .Where(e => e.Status == EnrollmentStatus.Active && scopedIds.Contains(e.StudentId)
                    && visibleClassIds.Contains(e.ClassId))
                .Select(e => e.StudentId)
                .Distinct()
                .CountAsync(cancellationToken);
        }

        var unassignedCount = totalImported - assignedCount;

        // Batch statistics via GroupBy
        var batchStats = await scopedBatches
            .GroupBy(b => b.Status)
            .Select(g => new { Status = g.Key, Count = g.Count() })
            .ToListAsync(cancellationToken);

        var pendingBatches = batchStats.FirstOrDefault(s => s.Status == ImportBatchStatus.Pending)?.Count ?? 0;
        var approvedBatches = batchStats.FirstOrDefault(s => s.Status == ImportBatchStatus.Approved)?.Count ?? 0;
        var rejectedBatches = batchStats.FirstOrDefault(s => s.Status == ImportBatchStatus.Rejected)?.Count ?? 0;
        var cancelledBatches = batchStats.FirstOrDefault(s => s.Status == ImportBatchStatus.Cancelled)?.Count ?? 0;
        var totalBatches = batchStats.Sum(s => s.Count);

        // Classes that currently hold at least one Hope School student (not the whole catalog).
        var totalClasses = totalImported == 0
            ? 0
            : await context.Enrollments.AsNoTracking()
                .Where(e => e.Status == EnrollmentStatus.Active && scopedIds.Contains(e.StudentId)
                    && visibleClassIds.Contains(e.ClassId))
                .Select(e => e.ClassId)
                .Distinct()
                .CountAsync(cancellationToken);

        return new HopeSchoolSummaryDto(
            totalImported,
            activeCount,
            awaitingReviewCount,
            assignedCount,
            unassignedCount,
            totalBatches,
            pendingBatches,
            approvedBatches,
            rejectedBatches,
            totalClasses,
            cancelledBatches);
    }
}
