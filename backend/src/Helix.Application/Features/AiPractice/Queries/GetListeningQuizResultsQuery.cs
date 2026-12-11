using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiPractice.Common;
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
    private readonly IListeningVideoLibrary _library;

    public GetListeningQuizResultsQueryHandler(
        IApplicationDbContext context, ICurrentUserService currentUser, IListeningVideoLibrary library)
    {
        _context = context;
        _currentUser = currentUser;
        _library = library;
    }

    public async Task<IReadOnlyList<ListeningQuizResultItemDto>> Handle(
        GetListeningQuizResultsQuery request,
        CancellationToken cancellationToken)
    {
        if (!_currentUser.IsAuthenticated || !long.TryParse(_currentUser.UserId, out var studentId))
            throw new UnauthorizedAccessException();

        // Every quiz has its own number of questions, so the best attempt is picked by share and its count and total
        // are kept together (a 3/3 and a 2/8 make "Best 3/3", never "3/8"). A student has few attempts: grouped here.
        var attempts = await _context.ListeningQuizAttempts
            .AsNoTracking()
            .Where(a => a.StudentId == studentId)
            .Select(a => new { a.VideoId, a.FirstTryCorrect, a.TotalQuestions, a.CreatedAt })
            .ToListAsync(cancellationToken);
        var finished = attempts
            .GroupBy(a => a.VideoId)
            .Select(g =>
            {
                var best = ListeningScores.Best(g.Select(a => new ListeningScore(a.FirstTryCorrect, a.TotalQuestions)));
                return new
                {
                    VideoId = g.Key,
                    Attempts = g.Count(),
                    Best = best?.FirstTryCorrect ?? 0,
                    Total = best?.TotalQuestions ?? 0,
                    Last = g.Max(a => a.CreatedAt)
                };
            })
            .ToList();

        var opened = await _context.StudentListeningVideos
            .AsNoTracking()
            .Where(v => v.StudentId == studentId)
            .Select(v => new { v.VideoId, v.LastOpenedAt })
            .ToListAsync(cancellationToken);

        var videoIds = finished.Select(r => r.VideoId).Union(opened.Select(o => o.VideoId)).ToList();
        if (videoIds.Count == 0) return [];

        var finishedOf = finished.ToDictionary(r => r.VideoId);
        var openedOf = opened.ToDictionary(o => o.VideoId);

        return videoIds
            .Select(videoId =>
            {
                finishedOf.TryGetValue(videoId, out var done);
                openedOf.TryGetValue(videoId, out var open);
                // Titles come from the library; a video practised before it left the library keeps an empty title.
                var t = _library.Find(videoId);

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
