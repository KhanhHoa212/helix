using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Submissions.Queries.GetSubmissionFileAccessUrl;

public class GetSubmissionFileAccessUrlQueryHandler : IRequestHandler<GetSubmissionFileAccessUrlQuery, string>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IFileStorageService _storage;

    public GetSubmissionFileAccessUrlQueryHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser,
        IFileStorageService storage)
    {
        _context = context;
        _currentUser = currentUser;
        _storage = storage;
    }

    public async Task<string> Handle(GetSubmissionFileAccessUrlQuery request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);
        var file = await _context.SubmissionFiles.AsNoTracking()
            .Where(item => item.Id == request.FileId && item.SubmissionId == request.SubmissionId)
            .Select(item => new
            {
                item.FileUrl,
                item.FileName,
                StudentId = item.Submission.StudentId,
                MentorId = item.Submission.Assignment.Class.MentorId
            })
            .SingleOrDefaultAsync(cancellationToken);

        if (file is null)
        {
            throw new NotFoundException(nameof(SubmissionFile), request.FileId);
        }

        var authorized = actor.Role == UserRole.Student && file.StudentId == actor.Id
            || actor.Role == UserRole.Mentor && file.MentorId == actor.Id;
        if (!authorized)
        {
            throw new ForbiddenAccessException("The file is outside the user's allowed scope.");
        }

        return request.Download
            ? await _storage.GetPresignedDownloadUrlAsync(file.FileUrl, file.FileName, TimeSpan.FromMinutes(15), cancellationToken)
            : await _storage.GetPresignedUrlAsync(file.FileUrl, TimeSpan.FromMinutes(15), cancellationToken);
    }
}
