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
                (joined, enrollments) => new { joined.Row, joined.User, Enrollments = enrollments });

        // Apply search filter
        if (!string.IsNullOrWhiteSpace(request.SearchTerm))
        {
            var search = request.SearchTerm.Trim().ToLower();
            query = query.Where(x => x.User.FullName.ToLower().Contains(search) || x.User.Email.ToLower().Contains(search));
        }

        // Apply placement status filter
        if (!string.IsNullOrWhiteSpace(request.PlacementStatus) && !string.Equals(request.PlacementStatus, "All", StringComparison.OrdinalIgnoreCase))
        {
            if (string.Equals(request.PlacementStatus, "Placed", StringComparison.OrdinalIgnoreCase))
            {
                query = query.Where(x => x.Enrollments.Any());
            }
            else if (string.Equals(request.PlacementStatus, "Unassigned", StringComparison.OrdinalIgnoreCase))
            {
                query = query.Where(x => !x.Enrollments.Any());
            }
        }

        // Apply program filter
        if (request.ProgramId.HasValue)
        {
            query = query.Where(x => x.Enrollments.Any(e => e.Class.Course.ProgramId == request.ProgramId.Value));
        }

        // Apply course filter
        if (request.CourseId.HasValue)
        {
            query = query.Where(x => x.Enrollments.Any(e => e.Class.CourseId == request.CourseId.Value));
        }

        // Get total count before paging
        var totalCount = await query.CountAsync(cancellationToken);

        // Deterministic ordering and paging
        var pagedRows = await query
            .OrderBy(x => x.User.FullName)
            .ThenBy(x => x.User.Id)
            .Skip((request.PageNumber - 1) * request.PageSize)
            .Take(request.PageSize)
            .Select(x => new
            {
                x.User.Id,
                x.User.FullName,
                x.User.Email,
                x.User.Phone,
                AccountStatus = x.User.Status.ToString(),
                ImportBatchId = x.Row.ImportBatchId,
                ImportedAt = x.Row.ImportBatch.CreatedAt,
                Placements = x.Enrollments
                    .OrderByDescending(e => e.EnrolledAt)
                    .Select(e => new HopeSchoolStudentPlacementDto(
                        e.ClassId,
                        e.Class.Name,
                        e.Class.CourseId,
                        e.Class.Course.Name,
                        e.Class.Course.ProgramId,
                        e.Class.Course.Program.Name,
                        e.EnrolledAt))
                    .ToList()
            })
            .ToListAsync(cancellationToken);

        var items = pagedRows.Select(x => new HopeSchoolStudentTrackingDto(
            x.Id,
            x.FullName,
            x.Email,
            x.Phone,
            x.AccountStatus,
            x.ImportBatchId,
            x.ImportedAt,
            x.Placements)).ToList();

        return new PagedResponse<HopeSchoolStudentTrackingDto>
        {
            Items = items,
            PageNumber = request.PageNumber,
            PageSize = request.PageSize,
            TotalCount = totalCount
        };
    }
}
