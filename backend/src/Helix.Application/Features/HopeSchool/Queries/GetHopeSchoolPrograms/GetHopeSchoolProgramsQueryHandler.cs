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

        // Consolidate DISTINCT COUNT and collection aggregations into a single projected expression
        var queryWithCounts = query.Select(p => new
        {
            Program = p,
            CourseCount = p.Courses.Count,
            ClassCount = p.Courses.SelectMany(c => c.Classes).Count(),
            HopeSchoolStudentsEnrolled = p.Courses
                .SelectMany(c => c.Classes)
                .SelectMany(cl => cl.Enrollments)
                .Where(e => e.Status == EnrollmentStatus.Active && studentIdQuery.Contains(e.StudentId))
                .Select(e => e.StudentId)
                .Distinct()
                .Count(),
            Courses = p.Courses
                .OrderBy(c => c.Name).ThenBy(c => c.Id)
                .Select(c => new
                {
                    c.Id,
                    c.Name,
                    Level = c.Level.ToString(),
                    ClassCount = c.Classes.Count,
                    EnrolledStudents = c.Classes
                        .SelectMany(cl => cl.Enrollments)
                        .Where(e => e.Status == EnrollmentStatus.Active && studentIdQuery.Contains(e.StudentId))
                        .Select(e => e.StudentId)
                        .Distinct()
                        .Count()
                })
        });

        var orderedQuery = (request.SortBy?.ToLowerInvariant()) switch
        {
            "students-desc" or "most-students" => queryWithCounts
                .OrderByDescending(x => x.HopeSchoolStudentsEnrolled)
                .ThenBy(x => x.Program.Name)
                .ThenBy(x => x.Program.Id),

            "classes-desc" or "most-classes" => queryWithCounts
                .OrderByDescending(x => x.ClassCount)
                .ThenBy(x => x.Program.Name)
                .ThenBy(x => x.Program.Id),

            "name-desc" => queryWithCounts
                .OrderByDescending(x => x.Program.Name)
                .ThenBy(x => x.Program.Id),

            "name-asc" => queryWithCounts
                .OrderBy(x => x.Program.Name)
                .ThenBy(x => x.Program.Id),

            _ => queryWithCounts
                .OrderByDescending(x => x.Program.StartDate)
                .ThenByDescending(x => x.Program.CreatedAt)
                .ThenBy(x => x.Program.Name)
                .ThenBy(x => x.Program.Id)
        };

        return orderedQuery
            .Skip((request.PageNumber - 1) * request.PageSize)
            .Take(request.PageSize)
            .Select(x => new HopeSchoolProgramDto(
                x.Program.Id,
                x.Program.Name,
                x.Program.Description,
                x.Program.Status.ToString(),
                x.Program.StartDate,
                x.Program.EndDate,
                x.CourseCount,
                x.ClassCount,
                x.HopeSchoolStudentsEnrolled,
                x.Courses
                    .Select(c => new HopeSchoolProgramCourseDto(
                        c.Id,
                        c.Name,
                        c.Level,
                        c.ClassCount,
                        c.EnrolledStudents))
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
