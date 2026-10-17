using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Responses;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.HopeSchool.DTOs;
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
            throw new ForbiddenAccessException("Only Hope School Representatives, Coordinators, or Admins can view student tracking.");
        }

        long? submittedById = actor.Role == UserRole.HopeSchoolRepresentative ? actor.Id : null;

        var countQuery = BuildCountQuery(context, submittedById, request);
        var totalCount = await countQuery.CountAsync(cancellationToken);

        var pagedQuery = BuildPagedTrackingQuery(context, submittedById, request);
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
        long? submittedById,
        GetHopeSchoolStudentsTrackingQuery request)
    {
        var importedStudentsQuery = context.ImportBatchRows.AsNoTracking()
            .Where(r => r.CreatedUserId != null
                && r.ImportBatch.Status == ImportBatchStatus.Approved);

        if (submittedById.HasValue)
        {
            importedStudentsQuery = importedStudentsQuery.Where(r => r.ImportBatch.SubmittedById == submittedById.Value);
        }

        var query = importedStudentsQuery
            .Join(
                context.Users.AsNoTracking(),
                row => row.CreatedUserId,
                user => user.Id,
                (row, user) => new { Row = row, User = user });

        if (!string.IsNullOrWhiteSpace(request.SearchTerm))
        {
            var search = request.SearchTerm.Trim().ToLower();
            query = query.Where(x => EF.Functions.Like(x.User.FullName.ToLower(), $"%{search}%")
                || EF.Functions.Like(x.User.Email.ToLower(), $"%{search}%"));
        }

        if (!string.IsNullOrWhiteSpace(request.PlacementStatus) && !string.Equals(request.PlacementStatus, "All", StringComparison.OrdinalIgnoreCase))
        {
            if (string.Equals(request.PlacementStatus, "Placed", StringComparison.OrdinalIgnoreCase))
            {
                query = query.Where(x => context.Enrollments.Any(e => e.StudentId == x.User.Id && e.Status == EnrollmentStatus.Active));
            }
            else if (string.Equals(request.PlacementStatus, "Unassigned", StringComparison.OrdinalIgnoreCase))
            {
                query = query.Where(x => !context.Enrollments.Any(e => e.StudentId == x.User.Id && e.Status == EnrollmentStatus.Active));
            }
        }

        if (request.ProgramId.HasValue)
        {
            query = query.Where(x => context.Enrollments.Any(e =>
                e.StudentId == x.User.Id
                && e.Status == EnrollmentStatus.Active
                && e.Class.Course.ProgramId == request.ProgramId.Value));
        }

        if (request.CourseId.HasValue)
        {
            query = query.Where(x => context.Enrollments.Any(e =>
                e.StudentId == x.User.Id
                && e.Status == EnrollmentStatus.Active
                && e.Class.CourseId == request.CourseId.Value));
        }

        return query.Select(x => x.User.Id);
    }

    public static IQueryable<HopeSchoolStudentTrackingDto> BuildPagedTrackingQuery(
        IApplicationDbContext context,
        long? submittedById,
        GetHopeSchoolStudentsTrackingQuery request)
    {
        var importedStudentsQuery = context.ImportBatchRows.AsNoTracking()
            .Where(r => r.CreatedUserId != null
                && r.ImportBatch.Status == ImportBatchStatus.Approved);

        if (submittedById.HasValue)
        {
            importedStudentsQuery = importedStudentsQuery.Where(r => r.ImportBatch.SubmittedById == submittedById.Value);
        }

        var query = importedStudentsQuery
            .Join(
                context.Users.AsNoTracking(),
                row => row.CreatedUserId,
                user => user.Id,
                (row, user) => new { Row = row, User = user });

        if (!string.IsNullOrWhiteSpace(request.SearchTerm))
        {
            var search = request.SearchTerm.Trim().ToLower();
            query = query.Where(x => EF.Functions.Like(x.User.FullName.ToLower(), $"%{search}%")
                || EF.Functions.Like(x.User.Email.ToLower(), $"%{search}%"));
        }

        if (!string.IsNullOrWhiteSpace(request.PlacementStatus) && !string.Equals(request.PlacementStatus, "All", StringComparison.OrdinalIgnoreCase))
        {
            if (string.Equals(request.PlacementStatus, "Placed", StringComparison.OrdinalIgnoreCase))
            {
                query = query.Where(x => context.Enrollments.Any(e => e.StudentId == x.User.Id && e.Status == EnrollmentStatus.Active));
            }
            else if (string.Equals(request.PlacementStatus, "Unassigned", StringComparison.OrdinalIgnoreCase))
            {
                query = query.Where(x => !context.Enrollments.Any(e => e.StudentId == x.User.Id && e.Status == EnrollmentStatus.Active));
            }
        }

        if (request.ProgramId.HasValue)
        {
            query = query.Where(x => context.Enrollments.Any(e =>
                e.StudentId == x.User.Id
                && e.Status == EnrollmentStatus.Active
                && e.Class.Course.ProgramId == request.ProgramId.Value));
        }

        if (request.CourseId.HasValue)
        {
            query = query.Where(x => context.Enrollments.Any(e =>
                e.StudentId == x.User.Id
                && e.Status == EnrollmentStatus.Active
                && e.Class.CourseId == request.CourseId.Value));
        }

        return query
            .OrderBy(x => x.User.FullName)
            .ThenBy(x => x.User.Id)
            .Skip((request.PageNumber - 1) * request.PageSize)
            .Take(request.PageSize)
            .Select(x => new HopeSchoolStudentTrackingDto(
                x.User.Id,
                x.User.FullName,
                x.User.Email,
                x.User.Phone,
                x.User.Status.ToString(),
                x.Row.ImportBatchId,
                x.Row.ImportBatch.CreatedAt,
                context.Enrollments.AsNoTracking()
                    .Where(e => e.StudentId == x.User.Id && e.Status == EnrollmentStatus.Active)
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
}
