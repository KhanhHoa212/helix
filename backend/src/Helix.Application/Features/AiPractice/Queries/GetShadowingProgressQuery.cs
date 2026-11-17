using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiPractice.DTOs;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.AiPractice.Queries.GetShadowingProgress;

/// <summary>Best result per shadowed sentence, for the progress badges in the listening lobby.</summary>
public sealed record GetShadowingProgressQuery : IRequest<IReadOnlyList<ShadowingProgressItemDto>>;

public sealed class GetShadowingProgressQueryHandler
    : IRequestHandler<GetShadowingProgressQuery, IReadOnlyList<ShadowingProgressItemDto>>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;

    public GetShadowingProgressQueryHandler(IApplicationDbContext context, ICurrentUserService currentUser)
    {
        _context = context;
        _currentUser = currentUser;
    }

    public async Task<IReadOnlyList<ShadowingProgressItemDto>> Handle(
        GetShadowingProgressQuery request,
        CancellationToken cancellationToken)
    {
        if (!_currentUser.IsAuthenticated || !long.TryParse(_currentUser.UserId, out var studentId))
            throw new UnauthorizedAccessException();

        return await _context.ShadowingAttempts
            .AsNoTracking()
            .Where(a => a.StudentId == studentId)
            .GroupBy(a => new { a.LessonId, a.SegmentId })
            .Select(g => new ShadowingProgressItemDto(
                g.Key.LessonId,
                g.Key.SegmentId,
                g.Max(a => a.OverallScore),
                g.Any(a => a.Passed),
                g.Count()))
            .ToListAsync(cancellationToken);
    }
}
