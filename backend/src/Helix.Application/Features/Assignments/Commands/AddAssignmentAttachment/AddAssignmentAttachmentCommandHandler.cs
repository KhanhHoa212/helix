using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Assignments.DTOs;
using Helix.Application.Features.Files;
using Helix.Application.Features.Exercises;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Assignments.Commands.AddAssignmentAttachment;

public class AddAssignmentAttachmentCommandHandler : IRequestHandler<AddAssignmentAttachmentCommand, AssignmentAttachmentDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IFileStorageService _storage;

    public AddAssignmentAttachmentCommandHandler(IApplicationDbContext context, ICurrentUserService currentUser, IFileStorageService storage)
    {
        _context = context;
        _currentUser = currentUser;
        _storage = storage;
    }

    public async Task<AssignmentAttachmentDto> Handle(AddAssignmentAttachmentCommand request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);
        var assignment = await _context.Assignments
            .Include(item => item.Class)
            .SingleOrDefaultAsync(item => item.Id == request.AssignmentId, cancellationToken);
        if (assignment is null)
        {
            throw new NotFoundException(nameof(Assignment), request.AssignmentId);
        }

        AssignmentAccess.RequireAssignedMentor(actor, assignment.Class.MentorId);
        if (assignment.Status != AssignmentStatus.Draft)
        {
            throw new ConflictException("Attachments can only be added while the assignment is a draft.");
        }

        var audioContentType = ExerciseAudio.ContentType(request.FileName);
        if (audioContentType is not null)
            await ExerciseAudio.ValidateContentAsync(request.FileStream, request.FileName, request.FileSize, cancellationToken);
        var storageKey = await _storage.UploadFileAsync(
            request.FileStream, request.FileName, audioContentType ?? request.ContentType, cancellationToken);
        var attachment = new AssignmentAttachment
        {
            AssignmentId = assignment.Id,
            FileName = request.FileName,
            FileUrl = storageKey
        };
        _context.AssignmentAttachments.Add(attachment);
        try
        {
            await _context.SaveChangesAsync(cancellationToken);
        }
        catch
        {
            await FileStorageCleanup.DeleteBestEffortAsync(_storage, [storageKey]);
            throw;
        }

        return new AssignmentAttachmentDto(attachment.Id, attachment.AssignmentId, attachment.FileName, attachment.CreatedAt);
    }
}
