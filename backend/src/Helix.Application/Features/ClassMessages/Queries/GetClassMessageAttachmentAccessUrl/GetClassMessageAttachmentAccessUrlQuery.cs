using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.ClassMessages.Common;
using Helix.Domain.Entities;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.ClassMessages.Queries.GetClassMessageAttachmentAccessUrl;

public sealed record GetClassMessageAttachmentAccessUrlQuery(
    long ClassId,
    long MessageId,
    long AttachmentId,
    bool Download = false) : IRequest<string>;

public sealed class GetClassMessageAttachmentAccessUrlQueryHandler
    : IRequestHandler<GetClassMessageAttachmentAccessUrlQuery, string>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IFileStorageService _storage;

    public GetClassMessageAttachmentAccessUrlQueryHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser,
        IFileStorageService storage)
    {
        _context = context;
        _currentUser = currentUser;
        _storage = storage;
    }

    public async Task<string> Handle(
        GetClassMessageAttachmentAccessUrlQuery request,
        CancellationToken cancellationToken)
    {
        var file = await _context.ClassMessageAttachments.AsNoTracking()
            .Where(a => a.Id == request.AttachmentId
                && a.MessageId == request.MessageId
                && a.Message.ClassId == request.ClassId)
            .Select(a => new
            {
                a.FileUrl,
                a.FileName,
                a.Message.ClassId,
                a.Message.StudentId
            })
            .SingleOrDefaultAsync(cancellationToken)
            ?? throw new NotFoundException(nameof(ClassMessageAttachment), request.AttachmentId);

        // Verify caller is authorized for this class & student thread before minting signed URL.
        await ClassMessagePolicy.EnsureThreadAccessAsync(
            _context, _currentUser, file.ClassId, file.StudentId, cancellationToken);

        return request.Download
            ? await _storage.GetPresignedDownloadUrlAsync(file.FileUrl, file.FileName, TimeSpan.FromMinutes(15), cancellationToken)
            : await _storage.GetPresignedUrlAsync(file.FileUrl, TimeSpan.FromMinutes(15), cancellationToken);
    }
}
