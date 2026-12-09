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

        var groupedSummaries = await _context.ClassMessages.AsNoTracking()
            .Where(m => m.ClassId == classId)
            .GroupBy(m => m.StudentId)
            .Select(g => new
            {
                StudentId = g.Key,
                MessageCount = g.Count(),
                UnreadCount = g.Count(m => m.SenderId != actor.Id && m.ReadAt == null),
                Latest = g.OrderByDescending(m => m.CreatedAt).ThenByDescending(m => m.Id)
                    .Select(m => new
                    {
                        StudentName = m.Student.FullName,
                        StudentEmail = m.Student.Email,
                        m.Content,
                        m.CreatedAt,
                        HasAttachments = m.Attachments.Any()
                    })
                    .FirstOrDefault()
            })
            .ToListAsync(cancellationToken);

        var statsByStudent = groupedSummaries
            .Where(g => g.Latest != null)
            .ToDictionary(g => g.StudentId);

        var studentMap = new Dictionary<long, (string Name, string Email)>();
        foreach (var s in enrolledStudents)
        {
            studentMap[s.StudentId] = (s.FullName, s.Email);
        }
        foreach (var kv in statsByStudent)
        {
            if (!studentMap.ContainsKey(kv.Key))
            {
                var latest = kv.Value.Latest!;
                studentMap[kv.Key] = (latest.StudentName, latest.StudentEmail);
            }
        }

        return studentMap
            .Select(kv =>
            {
                statsByStudent.TryGetValue(kv.Key, out var stat);
                var latest = stat?.Latest;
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
                    stat?.MessageCount ?? 0,
                    stat?.UnreadCount ?? 0,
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
