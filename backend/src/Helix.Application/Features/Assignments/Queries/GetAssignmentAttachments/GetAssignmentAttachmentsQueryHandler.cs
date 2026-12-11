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
        var isPrivileged = actor.Role is UserRole.Coordinator or UserRole.Admin;
        var isMentor = actor.Role == UserRole.Mentor;
        var isStudent = actor.Role == UserRole.Student;

        var assignment = await _context.Assignments.AsNoTracking()
            .Where(item => item.Id == request.AssignmentId)
            .Select(item => new
            {
                CanRead = isPrivileged
                    || (isMentor && item.Class.MentorId == actor.Id)
                    || (isStudent && item.Status != AssignmentStatus.Draft && item.Class.Enrollments.Any(enrollment =>
                        enrollment.StudentId == actor.Id && enrollment.Status == EnrollmentStatus.Active)),
                Attachments = _context.AssignmentAttachments
                    .Where(attachment => attachment.AssignmentId == item.Id
                        && (isPrivileged
                            || (isMentor && item.Class.MentorId == actor.Id)
                            || (isStudent && item.Status != AssignmentStatus.Draft && item.Class.Enrollments.Any(enrollment =>
                                enrollment.StudentId == actor.Id && enrollment.Status == EnrollmentStatus.Active))))
                    .OrderBy(attachment => attachment.Id)
                    .Select(attachment => new AssignmentAttachmentDto(
                        attachment.Id, attachment.AssignmentId, attachment.FileName, attachment.CreatedAt))
                    .ToList()
            })
            .SingleOrDefaultAsync(cancellationToken);
        if (assignment is null)
        {
            throw new NotFoundException(nameof(Assignment), request.AssignmentId);
        }

        if (!assignment.CanRead)
        {
            throw new ForbiddenAccessException("You cannot access these assignment attachments.");
        }

        return assignment.Attachments;
    }
}
