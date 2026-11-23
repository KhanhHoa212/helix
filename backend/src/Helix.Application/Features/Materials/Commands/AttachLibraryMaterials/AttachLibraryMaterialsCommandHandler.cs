using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Materials.Commands.AttachLibraryMaterials;

public class AttachLibraryMaterialsCommandHandler(
    IApplicationDbContext context,
    ICurrentUserService currentUser,
    IAppNotificationPublisher publisher)
    : IRequestHandler<AttachLibraryMaterialsCommand, int>
{
    public async Task<int> Handle(AttachLibraryMaterialsCommand request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(context, currentUser, cancellationToken);
        if (actor.Role != UserRole.Mentor || !await context.Classes.AsNoTracking()
                .AnyAsync(x => x.Id == request.ClassId && x.MentorId == actor.Id, cancellationToken))
            throw new ForbiddenAccessException("You may attach materials only to your assigned classes.");
        if (request.SessionId.HasValue && !await context.Sessions.AsNoTracking().AnyAsync(x =>
                x.Id == request.SessionId && x.ClassId == request.ClassId && x.MentorId == actor.Id
                && x.Status != SessionStatus.Cancelled, cancellationToken))
            throw new ForbiddenAccessException("The session is not available in this class.");
        var owner = MaterialLibraryAccess.Owner(actor, request.Shared, write: false);
        var added = 0;
        await context.ExecuteMaterialLibraryAsync(owner, async token =>
        {
            var folderIds = request.FolderIds.Distinct().ToHashSet();
            foreach (var id in folderIds)
                await MaterialLibraryAccess.RequireFolderAsync(context, id, owner, token);
            var frontier = folderIds.ToArray();
            while (frontier.Length > 0)
            {
                var children = await context.MaterialFolders.AsNoTracking()
                    .Where(x => x.LibraryOwnerId == owner && x.ParentId.HasValue && frontier.Contains(x.ParentId.Value))
                    .Select(x => x.Id).Take(1001).ToListAsync(token);
                frontier = children.Where(folderIds.Add).ToArray();
                if (folderIds.Count > 1000)
                    throw new ConflictException("Select fewer folders in one operation (maximum 1,000 folders).");
            }
            var explicitIds = request.MaterialIds.Distinct().ToArray();
            if (await context.Materials.CountAsync(x => explicitIds.Contains(x.Id) && x.LibraryOwnerId == owner && x.ArchivedAt == null, token) != explicitIds.Length)
                throw new ForbiddenAccessException("One or more files are not available in this library.");
            var ids = await context.Materials.AsNoTracking().Where(x => x.LibraryOwnerId == owner && x.ArchivedAt == null &&
                    (explicitIds.Contains(x.Id) || x.FolderId.HasValue && folderIds.Contains(x.FolderId.Value)))
                .Select(x => x.Id).Take(1001).ToListAsync(token);
            if (ids.Count > 1000)
                throw new ConflictException("Select fewer files in one operation (maximum 1,000 files).");
            if (request.SessionId.HasValue)
            {
                var existing = await context.SessionMaterials.Where(x => x.SessionId == request.SessionId)
                    .Select(x => x.MaterialId).ToListAsync(token);
                foreach (var id in ids.Except(existing))
                {
                    context.SessionMaterials.Add(new SessionMaterial
                    { SessionId = request.SessionId.Value, MaterialId = id, AttachedBy = actor.Id });
                    added++;
                }
            }
            else
            {
                var existing = await context.ClassMaterials.Where(x => x.ClassId == request.ClassId)
                    .Select(x => x.MaterialId).ToListAsync(token);
                foreach (var id in ids.Except(existing))
                {
                    context.ClassMaterials.Add(new ClassMaterial { ClassId = request.ClassId, MaterialId = id, AttachedBy = actor.Id });
                    added++;
                }
            }

            if (added > 0)
            {
                var studentIds = await context.Enrollments.AsNoTracking()
                    .Where(e => e.ClassId == request.ClassId && e.Status == EnrollmentStatus.Active && e.StudentId != actor.Id)
                    .Select(e => e.StudentId)
                    .ToListAsync(token);

                var title = "Tài liệu học tập mới";
                var content = request.SessionId.HasValue
                    ? (added == 1 ? "1 tài liệu mới đã được thêm vào buổi học." : $"{added} tài liệu mới đã được thêm vào buổi học.")
                    : (added == 1 ? "1 tài liệu mới đã được thêm vào lớp học." : $"{added} tài liệu mới đã được thêm vào lớp học.");

                publisher.EnqueueMany(studentIds, NotificationType.MaterialAdded, title, content, "/student/courses");
            }

            await context.SaveChangesAsync(token);
        }, cancellationToken);

        if (added > 0)
        {
            await publisher.DispatchQueuedRealtimeAsync(cancellationToken);
        }

        return added;
    }
}
