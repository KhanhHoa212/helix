using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Assignments.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Assignments.Queries.GetAssignmentAttachments;

public class GetAssignmentAttachmentsQueryHandler : IRequestHandler<GetAssignmentAttachmentsQuery, IReadOnlyCollection<AssignmentAttachmentDto>>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;

    public GetAssignmentAttachmentsQueryHandler(IApplicationDbContext context, ICurrentUserService currentUser)
    {
        _context = context;
        _currentUser = currentUser;
    }

    public async Task<IReadOnlyCollection<AssignmentAttachmentDto>> Handle(GetAssignmentAttachmentsQuery request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);
        var assignment = await _context.Assignments.AsNoTracking()
            .Where(item => item.Id == request.AssignmentId)
            .Select(item => new
            {
                item.Id, item.Status, item.Class.MentorId,
                IsEnrolled = item.Class.Enrollments.Any(enrollment => enrollment.StudentId == actor.Id && enrollment.Status == EnrollmentStatus.Active)
            })
            .SingleOrDefaultAsync(cancellationToken);
        if (assignment is null)
        {
            throw new NotFoundException(nameof(Assignment), request.AssignmentId);
        }

        var canRead = actor.Role is UserRole.Coordinator or UserRole.Admin
            || (actor.Role == UserRole.Mentor && assignment.MentorId == actor.Id)
            || (actor.Role == UserRole.Student && assignment.Status != AssignmentStatus.Draft && assignment.IsEnrolled);
        if (!canRead)
        {
            throw new ForbiddenAccessException("You cannot access these assignment attachments.");
        }

        return await _context.AssignmentAttachments.AsNoTracking()
            .Where(item => item.AssignmentId == request.AssignmentId)
            .OrderBy(item => item.Id)
            .Select(item => new AssignmentAttachmentDto(item.Id, item.AssignmentId, item.FileName, item.CreatedAt))
            .ToListAsync(cancellationToken);
    }
}
