using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Materials.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Materials.Commands.AttachSessionMaterial;

public class AttachSessionMaterialCommandHandler : IRequestHandler<AttachSessionMaterialCommand, SessionMaterialDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IAppNotificationPublisher _publisher;

    public AttachSessionMaterialCommandHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser,
        IAppNotificationPublisher publisher)
    {
        _context = context;
        _currentUser = currentUser;
        _publisher = publisher;
    }

    public async Task<SessionMaterialDto> Handle(AttachSessionMaterialCommand request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);
        var session = await _context.Sessions.AsNoTracking()
            .Where(item => item.Id == request.SessionId)
            .Select(item => new { item.ClassId, item.Status, item.MentorId })
            .SingleOrDefaultAsync(cancellationToken);
        if (session is null)
        {
            throw new NotFoundException(nameof(Session), request.SessionId);
        }

        if (actor.Role != UserRole.Mentor || session.MentorId != actor.Id)
        {
            throw new ForbiddenAccessException("Only the assigned mentor may attach session materials.");
        }

        if (session.Status == SessionStatus.Cancelled)
        {
            throw new ConflictException("Materials cannot be attached to a cancelled session.");
        }

        var material = await _context.Materials.AsNoTracking()
            .Include(item => item.SkillArea)
            .SingleOrDefaultAsync(
                item => item.Id == request.MaterialId && item.ArchivedAt == null && (item.UploadedBy == actor.Id || item.LibraryOwnerId == 0),
                cancellationToken);
        if (material is null)
        {
            throw new NotFoundException(nameof(Material), request.MaterialId);
        }

        SessionMaterialDto? result = null;
        async Task AttachAsync(CancellationToken token)
        {
            if (!await _context.Materials.AsNoTracking().AnyAsync(x => x.Id == material.Id && x.ArchivedAt == null, token))
                throw new NotFoundException(nameof(Material), request.MaterialId);
            var exists = await _context.SessionMaterials.AsNoTracking().AnyAsync(
                item => item.SessionId == request.SessionId && item.MaterialId == request.MaterialId,
                token);
            if (exists)
            {
                throw new ConflictException("The material is already attached to this session.");
            }

            var link = new SessionMaterial
            {
                SessionId = request.SessionId,
                MaterialId = request.MaterialId,
                DisplayOrder = request.DisplayOrder,
                AttachedBy = actor.Id
            };
            _context.SessionMaterials.Add(link);

            var studentIds = await _context.Enrollments.AsNoTracking()
                .Where(e => e.ClassId == session.ClassId && e.Status == EnrollmentStatus.Active && e.StudentId != actor.Id)
                .Select(e => e.StudentId)
                .ToListAsync(token);

            _publisher.EnqueueMany(
                studentIds,
                NotificationType.MaterialAdded,
                "Tài liệu học tập mới",
                $"Tài liệu \"{material.Title}\" đã được thêm vào buổi học.",
                "/student/courses");

            await _context.SaveChangesAsync(token);

            var dto = new MaterialDto(
                material.Id, material.Title, material.Description, material.FileType, material.FileSize,
                material.SkillAreaId, material.SkillArea.Name, material.Level, material.ClassId,
                material.UploadedBy, material.CreatedAt)
            { UpdatedAt = material.UpdatedAt, IsArchived = material.ArchivedAt != null };
            result = new SessionMaterialDto(dto, link.DisplayOrder, link.AttachedAt)
            { IsPostSession = link.IsPostSession };
        }
        if (material.LibraryOwnerId.HasValue)
            await _context.ExecuteMaterialLibraryAsync(material.LibraryOwnerId.Value, AttachAsync, cancellationToken);
        else
            await AttachAsync(cancellationToken);
        await _publisher.DispatchQueuedRealtimeAsync(cancellationToken);
        return result!;
    }
}
