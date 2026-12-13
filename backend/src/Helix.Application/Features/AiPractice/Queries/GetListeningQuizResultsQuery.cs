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
        var studentId = ListeningStudent.Id(_currentUser);

        // Every quiz has its own number of questions and every dictation its own number of words, so the best attempt is
        // picked by share and its count and total are kept together (a 3/3 and a 2/8 make "Best 3/3", never "3/8").
        // A student has few attempts: grouped here.
        var quizzes = ByVideo(await _context.ListeningQuizAttempts
            .AsNoTracking()
            .Where(a => a.StudentId == studentId)
            .Select(a => new Scored(a.VideoId, new ListeningScore(a.FirstTryCorrect, a.TotalQuestions), a.CreatedAt))
            .ToListAsync(cancellationToken));

        // The dictation table may not be there yet.
        var dictations = ByVideo(await _context.HasListeningDictationSchemaAsync(cancellationToken)
            ? await _context.ListeningDictationAttempts
                .AsNoTracking()
                .Where(a => a.StudentId == studentId)
                .Select(a => new Scored(a.VideoId, new ListeningScore(a.CorrectWords, a.TotalWords), a.CreatedAt))
                .ToListAsync(cancellationToken)
            : []);

        var opened = await _context.StudentListeningVideos
            .AsNoTracking()
            .Where(v => v.StudentId == studentId)
            .ToDictionaryAsync(v => v.VideoId, v => v.LastOpenedAt, cancellationToken);

        return quizzes.Keys.Union(dictations.Keys).Union(opened.Keys)
            .Select(videoId =>
            {
                var quiz = quizzes.GetValueOrDefault(videoId);
                var dictation = dictations.GetValueOrDefault(videoId);
                // Titles come from the library; a video practised before it left the library keeps an empty title.
                var t = _library.Find(videoId);
                // Videos finished before opens were kept have no open row: the last attempt is the last visit.
                var lastOpened = new[] { quiz?.Last, dictation?.Last, opened.GetValueOrDefault(videoId) }.Max()!.Value;
                return new ListeningQuizResultItemDto(
                    videoId,
                    quiz?.Attempts ?? 0,
                    quiz?.Best.FirstTryCorrect ?? 0,
                    quiz?.Best.TotalQuestions ?? 0,
                    quiz?.Last,
                    lastOpened,
                    t?.Title ?? string.Empty,
                    t?.ChannelTitle ?? string.Empty,
                    dictation?.Attempts ?? 0,
                    dictation?.Best.FirstTryCorrect ?? 0,
                    dictation?.Best.TotalQuestions ?? 0);
            })
            .OrderByDescending(r => r.LastOpenedAt)
            .ToList();
    }

    private sealed record Scored(string VideoId, ListeningScore Score, DateTimeOffset At);

    private sealed record VideoBest(int Attempts, ListeningScore Best, DateTimeOffset Last);

    private static Dictionary<string, VideoBest> ByVideo(IEnumerable<Scored> attempts) =>
        attempts
            .GroupBy(a => a.VideoId)
            .ToDictionary(
                g => g.Key,
                g => new VideoBest(g.Count(), ListeningScores.Best(g.Select(a => a.Score))!.Value, g.Max(a => a.At)));
}
