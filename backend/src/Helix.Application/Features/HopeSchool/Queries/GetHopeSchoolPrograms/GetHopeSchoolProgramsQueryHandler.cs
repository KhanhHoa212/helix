using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Responses;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.HopeSchool.DTOs;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.HopeSchool.Queries.GetHopeSchoolPrograms;

public class GetHopeSchoolProgramsQueryHandler(
    IApplicationDbContext context,
    ICurrentUserService currentUser) : IRequestHandler<GetHopeSchoolProgramsQuery, PagedResponse<HopeSchoolProgramDto>>
{
    public async Task<PagedResponse<HopeSchoolProgramDto>> Handle(
        GetHopeSchoolProgramsQuery request,
        CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(context, currentUser, cancellationToken);

        if (actor.Role != UserRole.HopeSchoolRepresentative
            && actor.Role != UserRole.Coordinator
            && actor.Role != UserRole.Admin)
        {
            throw new ForbiddenAccessException("Only Hope School Representatives, Coordinators, or Admins can view programs.");
        }

        long? submittedById = actor.Role == UserRole.HopeSchoolRepresentative ? actor.Id : null;

        var countQuery = BuildCountQuery(context, submittedById, request);
        var totalCount = await countQuery.CountAsync(cancellationToken);

        var pagedQuery = BuildPagedProgramsQuery(context, submittedById, request);
        var items = await pagedQuery.ToListAsync(cancellationToken);

        return new PagedResponse<HopeSchoolProgramDto>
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
        GetHopeSchoolProgramsQuery request)
    {
        return BuildFilteredProgramsQuery(context, submittedById, request)
            .Select(p => p.Id);
    }

    public static IQueryable<HopeSchoolProgramDto> BuildPagedProgramsQuery(
        IApplicationDbContext context,
        long? submittedById,
        GetHopeSchoolProgramsQuery request)
    {
        var studentIdQuery = GetHopeSchoolStudentIdsQuery(context, submittedById);
        var query = BuildFilteredProgramsQuery(context, submittedById, request);

        IOrderedQueryable<Helix.Domain.Entities.Program> orderedQuery;

        switch (request.SortBy?.ToLowerInvariant())
        {
            case "students-desc":
            case "most-students":
                orderedQuery = query
                    .OrderByDescending(p => p.Courses
                        .SelectMany(c => c.Classes)
                        .SelectMany(cl => cl.Enrollments)
                        .Where(e => e.Status == EnrollmentStatus.Active && studentIdQuery.Contains(e.StudentId))
                        .Select(e => e.StudentId)
                        .Distinct()
                        .Count())
                    .ThenBy(p => p.Name)
                    .ThenBy(p => p.Id);
                break;

            case "classes-desc":
            case "most-classes":
                orderedQuery = query
                    .OrderByDescending(p => p.Courses.SelectMany(c => c.Classes).Count())
                    .ThenBy(p => p.Name)
                    .ThenBy(p => p.Id);
                break;

            case "newest":
            case "start-date":
                orderedQuery = query
                    .OrderByDescending(p => p.StartDate)
                    .ThenByDescending(p => p.CreatedAt)
                    .ThenBy(p => p.Name)
                    .ThenBy(p => p.Id);
                break;

            case "name-desc":
                orderedQuery = query
                    .OrderByDescending(p => p.Name)
                    .ThenBy(p => p.Id);
                break;

            case "name-asc":
            default:
                orderedQuery = query
                    .OrderBy(p => p.Name)
                    .ThenBy(p => p.Id);
                break;
        }

        return orderedQuery
            .Skip((request.PageNumber - 1) * request.PageSize)
            .Take(request.PageSize)
            .Select(p => new HopeSchoolProgramDto(
                p.Id,
                p.Name,
                p.Description,
                p.Status.ToString(),
                p.StartDate,
                p.EndDate,
                p.Courses.Count,
                p.Courses.SelectMany(c => c.Classes).Count(),
                p.Courses.SelectMany(c => c.Classes)
                    .SelectMany(cl => cl.Enrollments)
                    .Where(e => e.Status == EnrollmentStatus.Active && studentIdQuery.Contains(e.StudentId))
                    .Select(e => e.StudentId)
                    .Distinct()
                    .Count(),
                p.Courses
                    .OrderBy(c => c.Name).ThenBy(c => c.Id)
                    .Select(c => new HopeSchoolProgramCourseDto(
                        c.Id,
                        c.Name,
                        c.Level.ToString(),
                        c.Classes.Count,
                        c.Classes.SelectMany(cl => cl.Enrollments)
                            .Where(e => e.Status == EnrollmentStatus.Active && studentIdQuery.Contains(e.StudentId))
                            .Select(e => e.StudentId)
                            .Distinct()
                            .Count()))
                    .ToList()));
    }

    private static IQueryable<long> GetHopeSchoolStudentIdsQuery(
        IApplicationDbContext context,
        long? submittedById)
    {
        var hopeSchoolStudentIds = context.ImportBatchRows.AsNoTracking()
            .Where(r => r.CreatedUserId != null
                && r.ImportBatch.Status == ImportBatchStatus.Approved);

        if (submittedById.HasValue)
        {
            hopeSchoolStudentIds = hopeSchoolStudentIds
                .Where(r => r.ImportBatch.SubmittedById == submittedById.Value);
        }

        return hopeSchoolStudentIds
            .Select(r => r.CreatedUserId!.Value)
            .Distinct();
    }

    private static IQueryable<Helix.Domain.Entities.Program> BuildFilteredProgramsQuery(
        IApplicationDbContext context,
        long? submittedById,
        GetHopeSchoolProgramsQuery request)
    {
        var studentIdQuery = GetHopeSchoolStudentIdsQuery(context, submittedById);
        var query = context.Programs.AsNoTracking();

        // Status filter
        if (!string.IsNullOrWhiteSpace(request.Status) && !string.Equals(request.Status, "All", StringComparison.OrdinalIgnoreCase))
        {
            var parsedStatus = Enum.Parse<ProgramStatus>(request.Status, true);
            query = query.Where(p => p.Status == parsedStatus);
        }
        else
        {
            // Default: show active and draft programs
            query = query.Where(p => p.Status == ProgramStatus.Active || p.Status == ProgramStatus.Draft);
        }

        // Search term filter
        if (!string.IsNullOrWhiteSpace(request.SearchTerm))
        {
            var search = request.SearchTerm.Trim().ToLower();
            query = query.Where(p => p.Name.ToLower().Contains(search)
                || (p.Description != null && p.Description.ToLower().Contains(search)));
        }

        // Has enrolled students filter
        if (request.HasEnrolledStudents.HasValue)
        {
            if (request.HasEnrolledStudents.Value)
            {
                query = query.Where(p => p.Courses
                    .SelectMany(c => c.Classes)
                    .SelectMany(cl => cl.Enrollments)
                    .Any(e => e.Status == EnrollmentStatus.Active && studentIdQuery.Contains(e.StudentId)));
            }
            else
            {
                query = query.Where(p => !p.Courses
                    .SelectMany(c => c.Classes)
                    .SelectMany(cl => cl.Enrollments)
                    .Any(e => e.Status == EnrollmentStatus.Active && studentIdQuery.Contains(e.StudentId)));
            }
        }

        return query;
    }
}
