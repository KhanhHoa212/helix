using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Materials.Queries.GetMaterialAccessUrl;

public class GetMaterialAccessUrlQueryHandler : IRequestHandler<GetMaterialAccessUrlQuery, string>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IFileStorageService _storage;

    public GetMaterialAccessUrlQueryHandler(IApplicationDbContext context, ICurrentUserService currentUser, IFileStorageService storage)
    {
        _context = context;
        _currentUser = currentUser;
        _storage = storage;
    }

    public async Task<string> Handle(GetMaterialAccessUrlQuery request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);
        var material = await _context.Materials.AsNoTracking()
            .Where(item => item.Id == request.MaterialId)
            .Select(item => new
            {
                item.FileType,
                item.Title,
                item.FileUrl,
                item.UploadedBy,
                item.LibraryOwnerId,
                IsAttached = item.ClassId != null
                    || item.ClassMaterials.Any()
                    || item.SessionMaterials.Any(),
                MentorCanAccess = item.Class != null && item.Class.MentorId == actor.Id
                    || item.ClassMaterials.Any(link => link.Class.MentorId == actor.Id)
                    || item.SessionMaterials.Any(link => link.Session.MentorId == actor.Id),
                StudentCanAccess = item.LibraryOwnerId == null && item.Class != null
                    && item.Class.Enrollments.Any(enrollment => enrollment.StudentId == actor.Id && enrollment.Status == EnrollmentStatus.Active)
                    || item.ClassMaterials.Any(link => link.Class.Enrollments.Any(enrollment =>
                    enrollment.StudentId == actor.Id && enrollment.Status == EnrollmentStatus.Active)) || item.SessionMaterials.Any(link =>
                    link.Session.Class.Enrollments.Any(enrollment =>
                        enrollment.StudentId == actor.Id && enrollment.Status == EnrollmentStatus.Active))
            })
            .SingleOrDefaultAsync(cancellationToken);

        if (material is null)
        {
            throw new NotFoundException(nameof(Material), request.MaterialId);
        }

        var authorized = actor.Role == UserRole.Mentor
                && (material.UploadedBy == actor.Id || material.LibraryOwnerId == 0 || material.MentorCanAccess)
            || ((actor.Role is UserRole.Coordinator or UserRole.Admin) && (material.LibraryOwnerId == 0 || material.IsAttached))
            || (actor.Role == UserRole.Student && material.StudentCanAccess);

        if (!authorized)
        {
            throw new ForbiddenAccessException("The material is outside the user's allowed scope.");
        }

        if (material.FileType == FileType.Link) return material.FileUrl;
        if (!request.Download)
            return await _storage.GetPresignedUrlAsync(material.FileUrl, TimeSpan.FromMinutes(15), cancellationToken);

        var extension = material.FileType switch { FileType.Pdf => ".pdf", FileType.Docx => ".docx", FileType.Video => ".mp4", FileType.Audio => Path.GetExtension(material.FileUrl), _ => "" };
        var filename = material.Title.EndsWith(extension, StringComparison.OrdinalIgnoreCase)
            ? material.Title : material.Title + extension;
        return await _storage.GetPresignedDownloadUrlAsync(material.FileUrl, filename, TimeSpan.FromMinutes(15), cancellationToken);
    }
}
