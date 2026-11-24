using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Responses;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.HopeSchool.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.HopeSchool.Queries.GetHopeSchoolStudentsTracking;

public class GetHopeSchoolStudentsTrackingQueryHandler(
    IApplicationDbContext context,
    ICurrentUserService currentUser) : IRequestHandler<GetHopeSchoolStudentsTrackingQuery, PagedResponse<HopeSchoolStudentTrackingDto>>
{
    public async Task<PagedResponse<HopeSchoolStudentTrackingDto>> Handle(
        GetHopeSchoolStudentsTrackingQuery request,
        CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(context, currentUser, cancellationToken);

        if (actor.Role != UserRole.HopeSchoolRepresentative
            && actor.Role != UserRole.Coordinator
            && actor.Role != UserRole.Admin)
        {
            throw new ForbiddenAccessException("Only Hope School Representatives, Coordinators, or Admins can view student tracking.", "HOPE_WORKSPACE_FORBIDDEN");
        }

        // All Hope School accounts share one dataset: representatives see the students
        // imported through every Hope School batch, not only their own submissions.
        var countQuery = BuildCountQuery(context, request);
        var totalCount = await countQuery.CountAsync(cancellationToken);

        var pagedQuery = BuildPagedTrackingQuery(context, request);
        var items = await pagedQuery.ToListAsync(cancellationToken);

        return new PagedResponse<HopeSchoolStudentTrackingDto>
        {
            Items = items,
            PageNumber = request.PageNumber,
            PageSize = request.PageSize,
            TotalCount = totalCount
        };
    }

    public static IQueryable<long> BuildCountQuery(
        IApplicationDbContext context,
        GetHopeSchoolStudentsTrackingQuery request)
        => BuildFilteredStudentsQuery(context, request).Select(u => u.Id);

    public static IQueryable<HopeSchoolStudentTrackingDto> BuildPagedTrackingQuery(
        IApplicationDbContext context,
        GetHopeSchoolStudentsTrackingQuery request)
    {
        var acceptedRows = HopeSchoolStudentScope.AcceptedRows(context);
        var visibleClassIds = HopeSchoolClassAccess.VisibleClassIds(context);

        // One line per student; the batch shown is the student's most recent accepted import,
        // or null for students that have no import row (admin-created or bulk-imported).
        return BuildFilteredStudentsQuery(context, request)
            .OrderBy(u => u.FullName)
            .ThenBy(u => u.Id)
            .Skip((request.PageNumber - 1) * request.PageSize)
            .Take(request.PageSize)
            .Select(u => new HopeSchoolStudentTrackingDto(
                u.Id,
                u.FullName,
                u.Email,
                u.Phone,
                u.Status.ToString(),
                acceptedRows
                    .Where(r => r.CreatedUserId == u.Id || r.MatchedUserId == u.Id)
                    .OrderByDescending(r => r.ImportBatch.CreatedAt)
                    .ThenByDescending(r => r.Id)
                    .Select(r => (long?)r.ImportBatchId)
                    .FirstOrDefault(),
                acceptedRows
                    .Where(r => r.CreatedUserId == u.Id || r.MatchedUserId == u.Id)
                    .OrderByDescending(r => r.ImportBatch.CreatedAt)
                    .ThenByDescending(r => r.Id)
                    .Select(r => (DateTimeOffset?)r.ImportBatch.CreatedAt)
                    .FirstOrDefault(),
                context.Enrollments.AsNoTracking()
                    .Where(e => e.StudentId == u.Id && e.Status == EnrollmentStatus.Active
                        && visibleClassIds.Contains(e.ClassId))
                    .OrderByDescending(e => e.EnrolledAt)
                    .Select(e => new HopeSchoolStudentPlacementDto(
                        e.ClassId,
                        e.Class.Name,
                        e.Class.CourseId,
                        e.Class.Course.Name,
                        e.Class.Course.ProgramId,
                        e.Class.Course.Program.Name,
                        e.EnrolledAt))
                    .ToList()));
    }

    private static IQueryable<User> BuildFilteredStudentsQuery(
        IApplicationDbContext context,
        GetHopeSchoolStudentsTrackingQuery request)
    {
        var studentIds = HopeSchoolStudentScope.StudentIds(context);
        var query = context.Users.AsNoTracking().Where(u => studentIds.Contains(u.Id));
        // Placement filters only count classes Hope School may open, like the list itself.
        var visibleClassIds = HopeSchoolClassAccess.VisibleClassIds(context);

        if (!string.IsNullOrWhiteSpace(request.SearchTerm))
        {
            var search = request.SearchTerm.Trim().ToLower();
            // Contains is translated with escaped wildcards, so "%" or "_" match literally.
            query = query.Where(u => u.FullName.ToLower().Contains(search)
                || u.Email.ToLower().Contains(search));
        }

        if (!string.IsNullOrWhiteSpace(request.PlacementStatus) && !string.Equals(request.PlacementStatus, "All", StringComparison.OrdinalIgnoreCase))
        {
            if (string.Equals(request.PlacementStatus, "Placed", StringComparison.OrdinalIgnoreCase))
            {
                query = query.Where(u => context.Enrollments.Any(e => e.StudentId == u.Id && e.Status == EnrollmentStatus.Active && visibleClassIds.Contains(e.ClassId)));
            }
            else if (string.Equals(request.PlacementStatus, "Unassigned", StringComparison.OrdinalIgnoreCase))
            {
                query = query.Where(u => !context.Enrollments.Any(e => e.StudentId == u.Id && e.Status == EnrollmentStatus.Active && visibleClassIds.Contains(e.ClassId)));
            }
            else if (string.Equals(request.PlacementStatus, "Moved", StringComparison.OrdinalIgnoreCase))
            {
                // Students with any transfer or drop in their placement history.
                query = query.Where(u => context.Enrollments.Any(e => e.StudentId == u.Id
                    && (e.Status == EnrollmentStatus.Transferred || e.Status == EnrollmentStatus.Dropped)
                    && visibleClassIds.Contains(e.ClassId)));
            }
        }

        if (request.ProgramId.HasValue)
        {
            query = query.Where(u => context.Enrollments.Any(e =>
                e.StudentId == u.Id
                && e.Status == EnrollmentStatus.Active
                && visibleClassIds.Contains(e.ClassId)
                && e.Class.Course.ProgramId == request.ProgramId.Value));
        }

        if (request.CourseId.HasValue)
        {
            query = query.Where(u => context.Enrollments.Any(e =>
                e.StudentId == u.Id
                && e.Status == EnrollmentStatus.Active
                && visibleClassIds.Contains(e.ClassId)
                && e.Class.CourseId == request.CourseId.Value));
        }

        return query;
    }
}
