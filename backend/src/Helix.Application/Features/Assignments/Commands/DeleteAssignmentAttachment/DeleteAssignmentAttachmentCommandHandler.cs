using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Assignments.Commands.DeleteAssignmentAttachment;

public class DeleteAssignmentAttachmentCommandHandler : IRequestHandler<DeleteAssignmentAttachmentCommand>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IFileStorageService _storage;

    public DeleteAssignmentAttachmentCommandHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser,
        IFileStorageService storage)
    {
        _context = context;
        _currentUser = currentUser;
        _storage = storage;
    }

    public async Task Handle(DeleteAssignmentAttachmentCommand request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);
        var attachment = await _context.AssignmentAttachments
            .Include(item => item.Assignment)
            .ThenInclude(assignment => assignment.Class)
            .SingleOrDefaultAsync(
                item => item.Id == request.AttachmentId && item.AssignmentId == request.AssignmentId,
                cancellationToken);
        if (attachment is null)
        {
            throw new NotFoundException(nameof(AssignmentAttachment), request.AttachmentId);
        }

        AssignmentAccess.RequireAssignedMentor(actor, attachment.Assignment.Class.MentorId);
        if (attachment.Assignment.Status != AssignmentStatus.Draft)
        {
            throw new ConflictException("Attachments can only be deleted while the assignment is a draft.");
        }

        if (!await _storage.DeleteFileAsync(attachment.FileUrl, cancellationToken))
        {
            throw new ConflictException(
                "The stored file could not be deleted. The attachment was kept so the operation can be retried.");
        }

        _context.AssignmentAttachments.Remove(attachment);
        await _context.SaveChangesAsync(cancellationToken);
    }
}
