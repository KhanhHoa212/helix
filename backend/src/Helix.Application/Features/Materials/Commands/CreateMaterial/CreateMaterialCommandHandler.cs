using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Materials.DTOs;
using Helix.Application.Features.Files;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Materials.Commands.CreateMaterial;

public class CreateMaterialCommandHandler : IRequestHandler<CreateMaterialCommand, MaterialDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IFileStorageService _storage;

    public CreateMaterialCommandHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser,
        IFileStorageService storage)
    {
        _context = context;
        _currentUser = currentUser;
        _storage = storage;
    }

    public async Task<MaterialDto> Handle(CreateMaterialCommand request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);
        var classInfo = await _context.Classes.AsNoTracking()
            .Where(item => item.Id == request.ClassId)
            .Select(item => new { item.MentorId })
            .SingleOrDefaultAsync(cancellationToken);

        if (classInfo is null)
        {
            throw new NotFoundException(nameof(Class), request.ClassId);
        }

        if (actor.Role != UserRole.Mentor || classInfo.MentorId != actor.Id)
        {
            throw new ForbiddenAccessException("Only the assigned mentor may add class materials.");
        }

        var skill = await _context.SkillAreas.AsNoTracking()
            .Where(item => item.Id == request.SkillAreaId)
            .Select(item => new { item.Name })
            .SingleOrDefaultAsync(cancellationToken);
        if (skill is null)
        {
            throw new NotFoundException(nameof(SkillArea), request.SkillAreaId);
        }

        string storageKey;
        if (request.FileType == FileType.Link)
        {
            storageKey = request.ExternalUrl!.Trim();
        }
        else
        {
            storageKey = await _storage.UploadFileAsync(
                request.FileStream!, request.FileName!, request.ContentType ?? "application/octet-stream", cancellationToken);
        }

        var material = new Material
        {
            Title = request.Title.Trim(),
            Description = string.IsNullOrWhiteSpace(request.Description) ? null : request.Description.Trim(),
            FileType = request.FileType,
            FileUrl = storageKey,
            FileSize = request.FileType == FileType.Link ? null : request.FileSize,
            SkillAreaId = request.SkillAreaId,
            Level = request.Level,
            ClassId = request.ClassId,
            UploadedBy = actor.Id
        };

        _context.Materials.Add(material);
        try
        {
            await _context.SaveChangesAsync(cancellationToken);
        }
        catch
        {
            if (request.FileType != FileType.Link)
            {
                await FileStorageCleanup.DeleteBestEffortAsync(_storage, [storageKey]);
            }

            throw;
        }

        return new MaterialDto(
            material.Id, material.Title, material.Description, material.FileType,
            material.FileSize, material.SkillAreaId, skill.Name, material.Level,
            request.ClassId, material.UploadedBy, material.CreatedAt);
    }
}
