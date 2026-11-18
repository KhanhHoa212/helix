using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiPractice.DTOs;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.AiPractice.Queries.GetListeningQuizResults;

/// <summary>
/// The current student's listening videos, one row per video: the ones they finished (with their score)
/// and the ones they only opened (no attempts yet), newest first.
/// </summary>
public sealed record GetListeningQuizResultsQuery : IRequest<IReadOnlyList<ListeningQuizResultItemDto>>;

public sealed class GetListeningQuizResultsQueryHandler
    : IRequestHandler<GetListeningQuizResultsQuery, IReadOnlyList<ListeningQuizResultItemDto>>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;

    public GetListeningQuizResultsQueryHandler(IApplicationDbContext context, ICurrentUserService currentUser)
    {
        _context = context;
        _currentUser = currentUser;
    }

    public async Task<IReadOnlyList<ListeningQuizResultItemDto>> Handle(
        GetListeningQuizResultsQuery request,
        CancellationToken cancellationToken)
    {
        if (!_currentUser.IsAuthenticated || !long.TryParse(_currentUser.UserId, out var studentId))
            throw new UnauthorizedAccessException();

        var finished = await _context.ListeningQuizAttempts
            .AsNoTracking()
            .Where(a => a.StudentId == studentId)
            .GroupBy(a => a.VideoId)
            .Select(g => new
            {
                VideoId = g.Key,
                Attempts = g.Count(),
                Best = g.Max(a => a.FirstTryCorrect),
                Total = g.Max(a => a.TotalQuestions),
                Last = g.Max(a => a.CreatedAt)
            })
            .ToListAsync(cancellationToken);

        var opened = await _context.StudentListeningVideos
            .AsNoTracking()
            .Where(v => v.StudentId == studentId)
            .Select(v => new { v.VideoId, v.LastOpenedAt })
            .ToListAsync(cancellationToken);

        var videoIds = finished.Select(r => r.VideoId).Union(opened.Select(o => o.VideoId)).ToList();
        if (videoIds.Count == 0) return [];

        // Titles come from the saved quiz of each video. A quiz can be missing (it is rewritten after reports),
        // so a row without one keeps an empty title and the lobby falls back to its catalog entry.
        var titles = await _context.ListeningQuizzes
            .AsNoTracking()
            .Where(q => videoIds.Contains(q.VideoId))
            .Select(q => new { q.VideoId, q.Title, q.ChannelTitle })
            .ToListAsync(cancellationToken);
        var titleOf = titles
            .GroupBy(t => t.VideoId)
            .ToDictionary(g => g.Key, g => g.First());
        var finishedOf = finished.ToDictionary(r => r.VideoId);
        var openedOf = opened.ToDictionary(o => o.VideoId);

        return videoIds
            .Select(videoId =>
            {
                finishedOf.TryGetValue(videoId, out var done);
                openedOf.TryGetValue(videoId, out var open);
                titleOf.TryGetValue(videoId, out var t);

                // Videos finished before opens were kept have no open row: the last attempt is the last visit.
                var lastOpened = done is null
                    ? open!.LastOpenedAt
                    : open is null || open.LastOpenedAt < done.Last ? done.Last : open.LastOpenedAt;
                return new ListeningQuizResultItemDto(
                    videoId,
                    done?.Attempts ?? 0,
                    done?.Best ?? 0,
                    done?.Total ?? 0,
                    done?.Last,
                    lastOpened,
                    t?.Title ?? string.Empty,
                    t?.ChannelTitle ?? string.Empty);
            })
            .OrderByDescending(r => r.LastOpenedAt)
            .ToList();
    }
}
