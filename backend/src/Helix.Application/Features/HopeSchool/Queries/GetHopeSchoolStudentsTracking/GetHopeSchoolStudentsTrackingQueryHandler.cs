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

        // Base query: students created from approved import batch rows
        var importedStudentsQuery = context.ImportBatchRows.AsNoTracking()
            .Where(r => r.CreatedUserId != null
                && r.ImportBatch.Status == ImportBatchStatus.Approved);

        // Scope to actor's own batches for HopeSchoolRepresentative
        if (actor.Role == UserRole.HopeSchoolRepresentative)
        {
            importedStudentsQuery = importedStudentsQuery.Where(r => r.ImportBatch.SubmittedById == actor.Id);
        }

        // Join with users and their enrollment info
        var query = importedStudentsQuery
            .Join(
                context.Users.AsNoTracking(),
                row => row.CreatedUserId,
                user => user.Id,
                (row, user) => new { Row = row, User = user })
            .GroupJoin(
                context.Enrollments.AsNoTracking()
                    .Where(e => e.Status == EnrollmentStatus.Active),
                joined => joined.User.Id,
                enrollment => enrollment.StudentId,
                (joined, enrollments) => new { joined.Row, joined.User, Enrollment = enrollments.FirstOrDefault() })
            .Select(x => new
            {
                x.User.Id,
                x.User.FullName,
                x.User.Email,
                x.User.Phone,
                x.User.Status,
                ImportBatchId = x.Row.ImportBatchId,
                ImportedAt = x.Row.ImportBatch.CreatedAt,
                x.Enrollment,
                EnrollmentClassId = x.Enrollment != null ? x.Enrollment.ClassId : (long?)null,
                ClassName = x.Enrollment != null ? x.Enrollment.Class.Name : null,
                CourseId = x.Enrollment != null ? x.Enrollment.Class.CourseId : (long?)null,
                CourseName = x.Enrollment != null ? x.Enrollment.Class.Course.Name : null,
                ProgramId = x.Enrollment != null ? x.Enrollment.Class.Course.ProgramId : (long?)null,
                ProgramName = x.Enrollment != null ? x.Enrollment.Class.Course.Program.Name : null,
                EnrolledAt = x.Enrollment != null ? x.Enrollment.EnrolledAt : (DateTimeOffset?)null
            });

        // Apply search filter
        if (!string.IsNullOrWhiteSpace(request.SearchTerm))
        {
            var search = request.SearchTerm.Trim().ToLower();
            query = query.Where(x => x.FullName.ToLower().Contains(search) || x.Email.ToLower().Contains(search));
        }

        // Apply placement status filter
        if (!string.IsNullOrWhiteSpace(request.PlacementStatus) && request.PlacementStatus != "All")
        {
            query = request.PlacementStatus switch
            {
                "Placed" => query.Where(x => x.EnrollmentClassId != null),
                "Unassigned" => query.Where(x => x.EnrollmentClassId == null),
                _ => query
            };
        }

        // Apply program filter
        if (request.ProgramId.HasValue)
        {
            query = query.Where(x => x.ProgramId == request.ProgramId.Value);
        }

        // Apply course filter
        if (request.CourseId.HasValue)
        {
            query = query.Where(x => x.CourseId == request.CourseId.Value);
        }

        // Get total count before paging
        var totalCount = await query.CountAsync(cancellationToken);

        // Deterministic ordering and paging
        var items = await query
            .OrderBy(x => x.FullName)
            .ThenBy(x => x.Id)
            .Skip((request.PageNumber - 1) * request.PageSize)
            .Take(request.PageSize)
            .Select(x => new HopeSchoolStudentTrackingDto(
                x.Id,
                x.FullName,
                x.Email,
                x.Phone,
                x.Status.ToString(),
                x.ImportBatchId,
                x.ImportedAt,
                x.EnrollmentClassId,
                x.ClassName,
                x.CourseId,
                x.CourseName,
                x.ProgramId,
                x.ProgramName,
                x.EnrolledAt))
            .ToListAsync(cancellationToken);

        return new PagedResponse<HopeSchoolStudentTrackingDto>
        {
            Items = items,
            PageNumber = request.PageNumber,
            PageSize = request.PageSize,
            TotalCount = totalCount
        };
    }
}
