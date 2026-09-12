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
                item.FileUrl,
                item.ClassId,
                MentorId = item.Class == null ? null : item.Class.MentorId
            })
            .SingleOrDefaultAsync(cancellationToken);

        if (material is null)
        {
            throw new NotFoundException(nameof(Material), request.MaterialId);
        }

        var authorized = actor.Role == UserRole.Mentor && material.MentorId == actor.Id;
        if (!authorized && actor.Role == UserRole.Student && material.ClassId.HasValue)
        {
            authorized = await _context.Enrollments.AsNoTracking().AnyAsync(
                item => item.ClassId == material.ClassId.Value && item.StudentId == actor.Id
                    && item.Status == EnrollmentStatus.Active, cancellationToken);
        }

        if (!authorized)
        {
            throw new ForbiddenAccessException("The material is outside the user's allowed scope.");
        }

        return material.FileType == FileType.Link
            ? material.FileUrl
            : await _storage.GetPresignedUrlAsync(material.FileUrl, TimeSpan.FromMinutes(15), cancellationToken);
    }
}
