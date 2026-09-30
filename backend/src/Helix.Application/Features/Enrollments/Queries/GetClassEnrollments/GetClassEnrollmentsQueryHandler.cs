using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Responses;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Enrollments.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Enrollments.Queries.GetClassEnrollments;

public class GetClassEnrollmentsQueryHandler : IRequestHandler<GetClassEnrollmentsQuery, PagedResponse<ClassEnrollmentDto>>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;

    public GetClassEnrollmentsQueryHandler(IApplicationDbContext context, ICurrentUserService currentUser)
    {
        _context = context;
        _currentUser = currentUser;
    }

    public async Task<PagedResponse<ClassEnrollmentDto>> Handle(GetClassEnrollmentsQuery request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);
        if (actor.Role != UserRole.Admin && actor.Role != UserRole.Coordinator && actor.Role != UserRole.Mentor)
        {
            throw new ForbiddenAccessException("You do not have permission to view class enrollments.");
        }

        var targetClass = await _context.Classes
            .AsNoTracking()
            .FirstOrDefaultAsync(c => c.Id == request.ClassId, cancellationToken);

        if (targetClass == null)
        {
            throw new NotFoundException(nameof(Class), request.ClassId);
        }

        if (actor.Role == UserRole.Mentor && targetClass.MentorId != actor.Id)
        {
            throw new ForbiddenAccessException("Mentors can only view enrollments for their assigned classes.");
        }

        var query = _context.Enrollments
            .AsNoTracking()
            .Where(e => e.ClassId == request.ClassId);

        if (request.Status.HasValue)
        {
            query = query.Where(e => e.Status == request.Status.Value);
        }

        if (!string.IsNullOrWhiteSpace(request.SearchTerm))
        {
            var search = request.SearchTerm.Trim().ToLower();
            query = query.Where(e =>
                e.Student.FullName.ToLower().Contains(search) ||
                e.Student.Email.ToLower().Contains(search) ||
                (e.Student.Phone != null && e.Student.Phone.Contains(search)));
        }

        var totalCount = await query.CountAsync(cancellationToken);

        var items = await query
            .OrderBy(e => e.Status == EnrollmentStatus.Active ? 0 : 1)
            .ThenByDescending(e => e.EnrolledAt)
            .ThenBy(e => e.Id)
            .Skip((request.PageNumber - 1) * request.PageSize)
            .Take(request.PageSize)
            .Select(e => new ClassEnrollmentDto(
                e.Id,
                e.StudentId,
                e.Student.FullName,
                e.Student.Email,
                e.Student.Phone,
                e.Student.Status,
                e.ClassId,
                e.Class.Name,
                e.Status,
                e.EnrolledAt,
                e.UnenrolledAt,
                e.TransferredToClassId,
                e.TransferredToClass != null ? e.TransferredToClass.Name : null
            ))
            .ToListAsync(cancellationToken);

        return new PagedResponse<ClassEnrollmentDto>
        {
            Items = items,
            PageNumber = request.PageNumber,
            PageSize = request.PageSize,
            TotalCount = totalCount
        };
    }
}
