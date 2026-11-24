using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.HopeSchool.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.HopeSchool.Queries.GetHopeSchoolStudentDetail;

public class GetHopeSchoolStudentDetailQueryHandler(
    IApplicationDbContext context,
    ICurrentUserService currentUser) : IRequestHandler<GetHopeSchoolStudentDetailQuery, HopeSchoolStudentDetailDto>
{
    public async Task<HopeSchoolStudentDetailDto> Handle(GetHopeSchoolStudentDetailQuery request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(context, currentUser, cancellationToken);

        if (actor.Role != UserRole.HopeSchoolRepresentative
            && actor.Role != UserRole.Coordinator
            && actor.Role != UserRole.Admin)
        {
            throw new ForbiddenAccessException("Only Hope School Representatives, Coordinators, or Admins can view Hope School students.", "HOPE_WORKSPACE_FORBIDDEN");
        }

        // Only Hope School students (non-pending student accounts) are visible here; any other user id is "not found",
        // so the endpoint cannot be used to look up arbitrary accounts.
        var isHopeStudent = await HopeSchoolStudentScope.StudentIds(context)
            .AnyAsync(id => id == request.StudentId, cancellationToken);
        if (!isHopeStudent)
            throw new NotFoundException(nameof(User), request.StudentId, "HOPE_STUDENT_NOT_FOUND");

        var student = await context.Users.AsNoTracking()
            .Where(u => u.Id == request.StudentId)
            .Select(u => new { u.Id, u.FullName, u.Email, u.Phone, Status = u.Status.ToString() })
            .SingleAsync(cancellationToken);

        // Only classes Hope School may open (same rule as the class workspace).
        var visibleClassIds = HopeSchoolClassAccess.VisibleClassIds(context);
        var placements = await context.Enrollments.AsNoTracking()
            .Where(e => e.StudentId == request.StudentId && e.Status == EnrollmentStatus.Active
                && visibleClassIds.Contains(e.ClassId))
            .OrderByDescending(e => e.EnrolledAt)
            .ThenBy(e => e.Id)
            .Select(e => new HopeSchoolStudentPlacementDto(
                e.ClassId,
                e.Class.Name,
                e.Class.CourseId,
                e.Class.Course.Name,
                e.Class.Course.ProgramId,
                e.Class.Course.Program.Name,
                e.EnrolledAt))
            .ToListAsync(cancellationToken);

        var imports = await context.ImportBatchRows.AsNoTracking()
            .Where(r => (r.CreatedUserId ?? r.MatchedUserId) == request.StudentId)
            .OrderByDescending(r => r.ImportBatch.CreatedAt)
            .ThenByDescending(r => r.Id)
            .Take(50) // bounded history for one student
            .Select(r => new HopeSchoolStudentImportDto(
                r.ImportBatchId,
                r.ImportBatch.CreatedAt,
                r.ImportBatch.Class != null ? r.ImportBatch.Class.Name : null,
                r.ImportBatch.Status == ImportBatchStatus.Cancelled ? "Cancelled" : r.ReviewStatus.ToString(),
                r.ReviewedAt,
                r.RejectionReason))
            .ToListAsync(cancellationToken);

        // Placement history: classes left by transfer or drop, most recent change first.
        var pastPlacements = await context.Enrollments.AsNoTracking()
            .Where(e => e.StudentId == request.StudentId
                && (e.Status == EnrollmentStatus.Transferred || e.Status == EnrollmentStatus.Dropped)
                && visibleClassIds.Contains(e.ClassId))
            .OrderByDescending(e => e.UnenrolledAt ?? e.EnrolledAt)
            .ThenByDescending(e => e.Id)
            .Take(50)
            .Select(e => new HopeSchoolPastPlacementDto(
                e.ClassId,
                e.Class.Name,
                e.Class.Course.Name,
                e.Class.Course.Program.Name,
                e.EnrolledAt,
                e.UnenrolledAt,
                e.Status.ToString(),
                e.TransferredToClass != null ? e.TransferredToClass.Name : null))
            .ToListAsync(cancellationToken);

        return new HopeSchoolStudentDetailDto(
            student.Id, student.FullName, student.Email, student.Phone, student.Status, placements, imports, pastPlacements);
    }
}
