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
            throw new ForbiddenAccessException("Only Hope School Representatives, Coordinators, or Admins can view this summary.");
        }

        // Students imported through Hope School batches: rows with a created user ID from approved batches
        var importedStudentIds = context.ImportBatchRows.AsNoTracking()
            .Where(r => r.CreatedUserId != null
                && r.ImportBatch.Status == ImportBatchStatus.Approved)
            .Select(r => r.CreatedUserId!.Value)
            .Distinct();

        // When the actor is a Hope School Representative, scope to their own batches
        var scopedBatches = context.ImportBatches.AsNoTracking();
        var scopedStudentIds = importedStudentIds;

        if (actor.Role == UserRole.HopeSchoolRepresentative)
        {
            scopedBatches = scopedBatches.Where(b => b.SubmittedById == actor.Id);
            scopedStudentIds = context.ImportBatchRows.AsNoTracking()
                .Where(r => r.CreatedUserId != null
                    && r.ImportBatch.Status == ImportBatchStatus.Approved
                    && r.ImportBatch.SubmittedById == actor.Id)
                .Select(r => r.CreatedUserId!.Value)
                .Distinct();
        }

        var totalImported = await scopedStudentIds.CountAsync(cancellationToken);

        var studentUsers = context.Users.AsNoTracking()
            .Where(u => scopedStudentIds.Contains(u.Id));

        var userStats = await studentUsers
            .GroupBy(u => u.Status)
            .Select(g => new { Status = g.Key, Count = g.Count() })
            .ToListAsync(cancellationToken);

        var activeCount = userStats.FirstOrDefault(s => s.Status == UserStatus.Active)?.Count ?? 0;
        var pendingCount = userStats.FirstOrDefault(s => s.Status == UserStatus.Pending)?.Count ?? 0;

        // Students with active enrollment
        var assignedCount = await context.Enrollments.AsNoTracking()
            .Where(e => e.Status == EnrollmentStatus.Active
                && scopedStudentIds.Contains(e.StudentId))
            .Select(e => e.StudentId)
            .Distinct()
            .CountAsync(cancellationToken);

        var unassignedCount = totalImported - assignedCount;

        // Batch statistics via GroupBy
        var batchStats = await scopedBatches
            .GroupBy(b => b.Status)
            .Select(g => new { Status = g.Key, Count = g.Count() })
            .ToListAsync(cancellationToken);

        var pendingBatches = batchStats.FirstOrDefault(s => s.Status == ImportBatchStatus.Pending)?.Count ?? 0;
        var approvedBatches = batchStats.FirstOrDefault(s => s.Status == ImportBatchStatus.Approved)?.Count ?? 0;
        var rejectedBatches = batchStats.FirstOrDefault(s => s.Status == ImportBatchStatus.Rejected)?.Count ?? 0;
        var totalBatches = batchStats.Sum(s => s.Count);

        var totalClasses = await context.Classes.AsNoTracking()
            .CountAsync(c => c.Course.Program.Status == ProgramStatus.Active || c.Course.Program.Status == ProgramStatus.Draft, cancellationToken);

        return new HopeSchoolSummaryDto(
            totalImported,
            activeCount,
            pendingCount,
            assignedCount,
            unassignedCount,
            totalBatches,
            pendingBatches,
            approvedBatches,
            rejectedBatches,
            totalClasses);
    }
}
