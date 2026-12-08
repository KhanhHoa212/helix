using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.ClassMessages.Common;
using Helix.Application.Features.ClassMessages.DTOs;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.ClassMessages.Queries.GetClassMessageThreads;

public sealed record GetClassMessageThreadsQuery(long ClassId) : IRequest<IReadOnlyList<ClassMessageThreadDto>>;

public sealed class GetClassMessageThreadsQueryHandler
    : IRequestHandler<GetClassMessageThreadsQuery, IReadOnlyList<ClassMessageThreadDto>>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;

    public GetClassMessageThreadsQueryHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser)
    {
        _context = context;
        _currentUser = currentUser;
    }

    public async Task<IReadOnlyList<ClassMessageThreadDto>> Handle(
        GetClassMessageThreadsQuery request,
        CancellationToken cancellationToken)
    {
        var (actor, classId, _, _) = await ClassMessagePolicy.EnsureMentorClassAccessAsync(
            _context, _currentUser, request.ClassId, cancellationToken);

        var enrolledStudents = await _context.Enrollments.AsNoTracking()
            .Where(e => e.ClassId == classId && e.Status == EnrollmentStatus.Active)
            .Select(e => new { e.StudentId, e.Student.FullName, e.Student.Email })
            .ToListAsync(cancellationToken);

        var messages = await _context.ClassMessages.AsNoTracking()
            .Where(m => m.ClassId == classId)
            .Select(m => new
            {
                m.StudentId,
                StudentName = m.Student.FullName,
                StudentEmail = m.Student.Email,
                m.SenderId,
                m.Content,
                m.CreatedAt,
                m.ReadAt,
                HasAttachments = m.Attachments.Any()
            })
            .ToListAsync(cancellationToken);

        var grouped = messages
            .GroupBy(m => m.StudentId)
            .ToDictionary(g => g.Key, g => g.OrderByDescending(x => x.CreatedAt).ToList());

        var studentMap = new Dictionary<long, (string Name, string Email)>();
        foreach (var s in enrolledStudents)
        {
            studentMap[s.StudentId] = (s.FullName, s.Email);
        }
        foreach (var kv in grouped)
        {
            if (!studentMap.ContainsKey(kv.Key))
            {
                var first = kv.Value[0];
                studentMap[kv.Key] = (first.StudentName, first.StudentEmail);
            }
        }

        return studentMap
            .Select(kv =>
            {
                grouped.TryGetValue(kv.Key, out var items);
                var latest = items?.FirstOrDefault();
                var unread = items?.Count(m => m.SenderId != actor.Id && m.ReadAt == null) ?? 0;
                var preview = latest is null
                    ? null
                    : string.IsNullOrWhiteSpace(latest.Content)
                        ? null
                        : latest.Content.Length > 100
                            ? latest.Content[..100] + "…"
                            : latest.Content;

                return new ClassMessageThreadDto(
                    kv.Key,
                    kv.Value.Name,
                    kv.Value.Email,
                    items?.Count ?? 0,
                    unread,
                    preview,
                    latest?.HasAttachments ?? false,
                    latest?.CreatedAt);
            })
            .OrderByDescending(t => t.UnreadCount > 0)
            .ThenByDescending(t => t.LastMessageAt ?? DateTimeOffset.MinValue)
            .ThenBy(t => t.StudentName, StringComparer.CurrentCultureIgnoreCase)
            .ToList();
    }
}
