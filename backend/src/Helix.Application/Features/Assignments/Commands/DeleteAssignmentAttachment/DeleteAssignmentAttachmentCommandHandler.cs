using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Exercises;
using Helix.Application.Features.Files;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Assignments.Commands.DeleteAssignmentAttachment;

public class DeleteAssignmentAttachmentCommandHandler : IRequestHandler<DeleteAssignmentAttachmentCommand>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;

    public DeleteAssignmentAttachmentCommandHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser)
    {
        _context = context;
        _currentUser = currentUser;
    }

    public Task Handle(DeleteAssignmentAttachmentCommand request, CancellationToken cancellationToken) =>
        _context.ExecuteAssignmentRevisionAsync(request.AssignmentId, token => DeleteLockedAsync(request, token), cancellationToken);

    private async Task DeleteLockedAsync(DeleteAssignmentAttachmentCommand request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);
        var attachment = await _context.AssignmentAttachments
            .Include(item => item.Assignment)
            .ThenInclude(assignment => assignment.Class)
            .Include(item => item.Assignment.Exercise)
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

        if (ExerciseAudio.Keys(attachment.Assignment.Exercise?.DraftJson).Contains(attachment.FileUrl, StringComparer.Ordinal))
            throw new ConflictException("Remove this audio from its exercise questions and save the draft before deleting the attachment.");

        // Removing metadata and queueing storage cleanup commit together. A failed
        // database write must leave the original file available for retry.
        _context.AssignmentAttachments.Remove(attachment);
        FileStorageCleanup.EnqueueAssignmentFiles(_context, [attachment.FileUrl]);
        await _context.SaveChangesAsync(cancellationToken);
    }
}
