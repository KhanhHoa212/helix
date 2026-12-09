using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.ClassMessages.Common;
using Helix.Application.Features.ClassMessages.DTOs;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.ClassMessages.Queries.GetClassMessages;

public sealed record GetClassMessagesQuery(
    long ClassId,
    long? StudentId = null,
    long? SessionId = null,
    long? BeforeId = null,
    int Limit = 25,
    string? Search = null,
    bool AttachmentsOnly = false,
    bool MarkAsRead = true) : IRequest<ClassMessagesPageDto>;

public sealed class GetClassMessagesQueryHandler
    : IRequestHandler<GetClassMessagesQuery, ClassMessagesPageDto>
{
    private static readonly string[] ImageExtensions = [".png", ".jpg", ".jpeg", ".webp"];
    private static readonly TimeSpan PreviewUrlTtl = TimeSpan.FromMinutes(15);

    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IFileStorageService _storage;

    public GetClassMessagesQueryHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser,
        IFileStorageService storage)
    {
        _context = context;
        _currentUser = currentUser;
        _storage = storage;
    }

    public async Task<ClassMessagesPageDto> Handle(
        GetClassMessagesQuery request,
        CancellationToken cancellationToken)
    {
        var access = await ClassMessagePolicy.EnsureThreadAccessAsync(
            _context, _currentUser, request.ClassId, request.StudentId, cancellationToken);

        var limit = Math.Clamp(request.Limit, 1, 50);
        var trimmedSearch = request.Search?.Trim();
        var isDefaultLatestFetch = request.MarkAsRead
            && !request.BeforeId.HasValue
            && string.IsNullOrWhiteSpace(trimmedSearch)
            && !request.AttachmentsOnly;

        if (isDefaultLatestFetch)
        {
            var unreadIncoming = await _context.ClassMessages
                .Where(m => m.ClassId == access.ClassId
                    && m.StudentId == access.TargetStudentId
                    && m.SenderId != access.Actor.Id
                    && m.ReadAt == null)
                .ToListAsync(cancellationToken);

            if (unreadIncoming.Count > 0)
            {
                var now = DateTimeOffset.UtcNow;
                foreach (var item in unreadIncoming)
                {
                    item.ReadAt = now;
                }
                await _context.SaveChangesAsync(cancellationToken);
            }
        }

        var baseQuery = _context.ClassMessages.AsNoTracking()
            .Where(m => m.ClassId == access.ClassId && m.StudentId == access.TargetStudentId);

        if (request.SessionId.HasValue && request.SessionId.Value > 0)
        {
            baseQuery = baseQuery.Where(m => m.SessionId == request.SessionId.Value);
        }

        if (request.AttachmentsOnly)
        {
            baseQuery = baseQuery.Where(m => m.Attachments.Any());
        }

        if (!string.IsNullOrWhiteSpace(trimmedSearch))
        {
            var lower = trimmedSearch.ToLowerInvariant();
            baseQuery = baseQuery.Where(m =>
                m.Content.ToLower().Contains(lower)
                || m.Attachments.Any(a => a.FileName.ToLower().Contains(lower)));
        }

        var totalCount = await baseQuery.CountAsync(cancellationToken);

        var pagedQuery = baseQuery;
        if (request.BeforeId.HasValue && request.BeforeId.Value > 0)
        {
            pagedQuery = pagedQuery.Where(m => m.Id < request.BeforeId.Value);
        }

        var fetched = await pagedQuery
            .OrderByDescending(m => m.Id)
            .Take(limit + 1)
            .Select(m => new
            {
                m.Id,
                m.ClassId,
                m.StudentId,
                m.SenderId,
                SenderName = m.Sender.FullName,
                SenderRole = m.Sender.Role,
                m.SessionId,
                SessionTitle = m.Session != null ? m.Session.Title : null,
                m.Content,
                m.CreatedAt,
                m.ReadAt,
                Attachments = m.Attachments
                    .OrderBy(a => a.Id)
                    .Select(a => new { a.Id, a.FileName, a.FileUrl, a.ContentType, a.FileSize })
                    .ToList()
            })
            .ToListAsync(cancellationToken);

        var hasMore = fetched.Count > limit;
        if (hasMore)
        {
            fetched.RemoveAt(fetched.Count - 1);
        }

        // Messenger displays messages chronologically (oldest at top, newest at bottom).
        fetched.Reverse();

        var previewTasks = new Dictionary<long, Task<string?>>();
        foreach (var row in fetched)
        {
            foreach (var att in row.Attachments)
            {
                if (IsImageAttachment(att.FileName, att.ContentType) && !string.IsNullOrWhiteSpace(att.FileUrl))
                {
                    previewTasks[att.Id] = TrySignPreviewAsync(att.FileUrl, cancellationToken);
                }
            }
        }

        if (previewTasks.Count > 0)
        {
            await Task.WhenAll(previewTasks.Values);
        }

        var items = fetched
            .Select(r => new ClassMessageDto(
                r.Id,
                r.ClassId,
                r.StudentId,
                r.SenderId,
                r.SenderName,
                r.SenderRole,
                r.SenderId == access.Actor.Id,
                r.SessionId,
                r.SessionTitle,
                r.Content,
                r.CreatedAt,
                r.ReadAt,
                r.Attachments
                    .Select(a => new ClassMessageAttachmentDto(
                        a.Id,
                        a.FileName,
                        a.ContentType,
                        a.FileSize,
                        previewTasks.TryGetValue(a.Id, out var task) ? task.Result : null))
                    .ToList()))
            .ToList();

        var nextBeforeId = hasMore && items.Count > 0 ? items[0].Id : (long?)null;

        return new ClassMessagesPageDto(items, hasMore, nextBeforeId, totalCount);
    }

    internal static bool IsImageAttachment(string fileName, string contentType)
    {
        if (!string.IsNullOrWhiteSpace(contentType)
            && contentType.StartsWith("image/", StringComparison.OrdinalIgnoreCase))
        {
            return true;
        }
        var ext = Path.GetExtension(fileName);
        return !string.IsNullOrWhiteSpace(ext)
            && ImageExtensions.Contains(ext, StringComparer.OrdinalIgnoreCase);
    }

    private async Task<string?> TrySignPreviewAsync(string fileUrl, CancellationToken cancellationToken)
    {
        try
        {
            var url = await _storage.GetPresignedUrlAsync(fileUrl, PreviewUrlTtl, cancellationToken);
            return string.IsNullOrWhiteSpace(url) ? null : url;
        }
        catch
        {
            return null;
        }
    }
}
