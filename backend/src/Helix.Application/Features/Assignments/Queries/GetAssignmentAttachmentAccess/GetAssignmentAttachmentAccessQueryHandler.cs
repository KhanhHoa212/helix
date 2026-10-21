using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Assignments.Queries.GetAssignmentAttachmentAccess;

public class GetAssignmentAttachmentAccessQueryHandler : IRequestHandler<GetAssignmentAttachmentAccessQuery, string>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IFileStorageService _storage;

    public GetAssignmentAttachmentAccessQueryHandler(IApplicationDbContext context, ICurrentUserService currentUser, IFileStorageService storage)
    {
        _context = context;
        _currentUser = currentUser;
        _storage = storage;
    }

    public async Task<string> Handle(GetAssignmentAttachmentAccessQuery request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);
        var attachment = await _context.AssignmentAttachments.AsNoTracking()
            .Where(item => item.Id == request.AttachmentId && item.AssignmentId == request.AssignmentId)
            .Select(item => new
            {
                item.FileName, item.FileUrl, item.Assignment.Status, item.Assignment.Class.MentorId,
                IsEnrolled = item.Assignment.Class.Enrollments.Any(enrollment => enrollment.StudentId == actor.Id && enrollment.Status == EnrollmentStatus.Active)
            })
            .SingleOrDefaultAsync(cancellationToken);
        if (attachment is null)
        {
            throw new NotFoundException(nameof(AssignmentAttachment), request.AttachmentId);
        }

        var canRead = actor.Role is UserRole.Coordinator or UserRole.Admin
            || (actor.Role == UserRole.Mentor && attachment.MentorId == actor.Id)
            || (actor.Role == UserRole.Student && attachment.Status != AssignmentStatus.Draft && attachment.IsEnrolled);
        if (!canRead)
        {
            throw new ForbiddenAccessException("You cannot access this assignment attachment.");
        }

        return request.Download
            ? await _storage.GetPresignedDownloadUrlAsync(attachment.FileUrl, attachment.FileName, TimeSpan.FromMinutes(15), cancellationToken)
            : await _storage.GetPresignedUrlAsync(attachment.FileUrl, TimeSpan.FromMinutes(15), cancellationToken);
    }
}
