using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.ClassMessages.DTOs;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.ClassMessages.Queries.GetClassMessageInbox;

public sealed record GetClassMessageInboxQuery : IRequest<ClassMessageInboxSummaryDto>;

public sealed class GetClassMessageInboxQueryHandler
    : IRequestHandler<GetClassMessageInboxQuery, ClassMessageInboxSummaryDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;

    public GetClassMessageInboxQueryHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser)
    {
        _context = context;
        _currentUser = currentUser;
    }

    public async Task<ClassMessageInboxSummaryDto> Handle(
        GetClassMessageInboxQuery request,
        CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);

        List<ClassCandidate> classes;

        if (actor.Role == UserRole.Student)
        {
            var enrolledClassIds = await _context.Enrollments.AsNoTracking()
                .Where(e => e.StudentId == actor.Id && e.Status == EnrollmentStatus.Active)
                .Select(e => e.ClassId)
                .Distinct()
                .ToListAsync(cancellationToken);

            if (enrolledClassIds.Count == 0)
            {
                return new ClassMessageInboxSummaryDto(0, []);
            }

            classes = await _context.Classes.AsNoTracking()
                .Where(c => enrolledClassIds.Contains(c.Id) && c.Status != ClassStatus.Archived)
                .Select(c => new ClassCandidate(
                    c.Id,
                    c.Name,
                    c.Course != null ? c.Course.Name : string.Empty,
                    c.Mentor != null ? c.Mentor.FullName : null))
                .ToListAsync(cancellationToken);
        }
        else if (actor.Role == UserRole.Mentor)
        {
            var sessionClassIds = await _context.Sessions.AsNoTracking()
                .Where(s => s.MentorId == actor.Id)
                .Select(s => s.ClassId)
                .Distinct()
                .ToListAsync(cancellationToken);

            classes = await _context.Classes.AsNoTracking()
                .Where(c => c.Status != ClassStatus.Archived
                    && (c.MentorId == actor.Id || sessionClassIds.Contains(c.Id)))
                .Select(c => new ClassCandidate(
                    c.Id,
                    c.Name,
                    c.Course != null ? c.Course.Name : string.Empty,
                    c.Mentor != null ? c.Mentor.FullName : null))
                .ToListAsync(cancellationToken);
        }
        else
        {
            return new ClassMessageInboxSummaryDto(0, []);
        }

        if (classes.Count == 0)
        {
            return new ClassMessageInboxSummaryDto(0, []);
        }

        var classIds = classes.Select(c => c.ClassId).ToList();

        var messagesQuery = _context.ClassMessages.AsNoTracking()
            .Where(m => classIds.Contains(m.ClassId));

        if (actor.Role == UserRole.Student)
        {
            messagesQuery = messagesQuery.Where(m => m.StudentId == actor.Id);
        }

        var rawMessages = await messagesQuery
            .Select(m => new
            {
                m.Id,
                m.ClassId,
                m.StudentId,
                StudentName = m.Student != null ? m.Student.FullName : null,
                m.SenderId,
                m.Content,
                m.CreatedAt,
                m.ReadAt,
                HasAttachments = m.Attachments.Any()
            })
            .ToListAsync(cancellationToken);

        var statsByClass = rawMessages
            .GroupBy(m => m.ClassId)
            .ToDictionary(
                g => g.Key,
                g =>
                {
                    var latest = g.OrderByDescending(m => m.CreatedAt).ThenByDescending(m => m.Id).First();
                    var unread = g.Count(m => m.SenderId != actor.Id && m.ReadAt == null);
                    var preview = string.IsNullOrWhiteSpace(latest.Content)
                        ? null
                        : latest.Content.Length > 120
                            ? latest.Content[..120].TrimEnd() + "…"
                            : latest.Content;
                    return new ClassStats(
                        unread,
                        g.Count(),
                        preview,
                        latest.HasAttachments,
                        latest.CreatedAt,
                        latest.StudentId,
                        latest.StudentName);
                });

        var items = classes
            .Select(c =>
            {
                statsByClass.TryGetValue(c.ClassId, out var stat);
                return new ClassMessageInboxClassDto(
                    c.ClassId,
                    c.ClassName,
                    c.CourseName,
                    c.MentorName,
                    stat?.UnreadCount ?? 0,
                    stat?.MessageCount ?? 0,
                    stat?.LastMessagePreview,
                    stat?.LastHasAttachments ?? false,
                    stat?.LastMessageAt,
                    stat?.LastStudentId,
                    stat?.LastStudentName);
            })
            .OrderByDescending(c => c.UnreadCount > 0)
            .ThenByDescending(c => c.LastMessageAt ?? DateTimeOffset.MinValue)
            .ThenBy(c => c.ClassName, StringComparer.OrdinalIgnoreCase)
            .ToList();

        var totalUnread = items.Sum(c => c.UnreadCount);
        return new ClassMessageInboxSummaryDto(totalUnread, items);
    }

    private sealed record ClassCandidate(long ClassId, string ClassName, string CourseName, string? MentorName);

    private sealed record ClassStats(
        int UnreadCount,
        int MessageCount,
        string? LastMessagePreview,
        bool LastHasAttachments,
        DateTimeOffset LastMessageAt,
        long LastStudentId,
        string? LastStudentName);
}
