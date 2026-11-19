using System.Text.Json;
using FluentValidation;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiPractice.Common;
using Helix.Application.Features.AiPractice.DTOs;
using Helix.Application.Features.AiPractice.Queries.GetStudentAiContext;
using Helix.Application.Features.AiPractice.Queries.GetVideoTranscript;
using Helix.Domain.Entities;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.AiPractice.Queries.GetListeningQuiz;

/// <summary>
/// Comprehension questions for a library video, pitched at the student's current CEFR level. The first student at a
/// level to start a video has DeepSeek write them from the video's saved transcript, and the checked result is kept;
/// later students at that level read the saved quiz, so a video costs one AI call per level.
/// </summary>
public sealed record GetListeningQuizQuery(string VideoId) : IRequest<ListeningQuizDto>;

public sealed class GetListeningQuizQueryValidator : AbstractValidator<GetListeningQuizQuery>
{
    public GetListeningQuizQueryValidator()
    {
        RuleFor(x => x.VideoId)
            .NotEmpty()
            .Matches("^[A-Za-z0-9_-]{11}$")
            .WithMessage("That is not a YouTube video id.");
    }
}

/// <summary>Reads a saved quiz the way students see it: without questions reported too often.</summary>
public static class ListeningQuizReading
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public static List<ListeningQuizQuestionDto> AllQuestions(ListeningQuiz quiz) =>
        JsonSerializer.Deserialize<List<ListeningQuizQuestionDto>>(quiz.QuestionsJson, Json) ?? [];

    public static async Task<HashSet<string>> HiddenQuestionIdsAsync(
        IApplicationDbContext context, long quizId, CancellationToken cancellationToken)
    {
        var hidden = await context.ListeningQuestionReports
            .AsNoTracking()
            .Where(r => r.QuizId == quizId)
            .GroupBy(r => r.QuestionId)
            .Where(g => g.Count() >= ListeningQuizRules.ReportsToHide)
            .Select(g => g.Key)
            .ToListAsync(cancellationToken);
        return hidden.ToHashSet(StringComparer.OrdinalIgnoreCase);
    }

    public static async Task<List<ListeningQuizQuestionDto>> VisibleQuestionsAsync(
        IApplicationDbContext context, ListeningQuiz quiz, CancellationToken cancellationToken)
    {
        var hidden = await HiddenQuestionIdsAsync(context, quiz.Id, cancellationToken);
        return AllQuestions(quiz).Where(q => !hidden.Contains(q.Id)).ToList();
    }
}

public static class ListeningQuizRules
{
    /// <summary>Reports from this many different students hide a question.</summary>
    public const int ReportsToHide = 3;

    /// <summary>About 12 minutes of speech; longer videos are quizzed on their first part only.</summary>
    public const int MaxTranscriptWords = 1800;
    public const int MinSentences = 5;
    public const int MinValidQuestions = 3;

    public const string MultipleChoice = "multiple_choice";
    public const string TrueFalse = "true_false";

    private const int MaxQuestionLength = 300;
    private const int MaxOptionLength = 150;
    private const int MaxExplanationLength = 600;

    public const int MinQuestions = 3;
    public const int MaxQuestions = 8;

    /// <summary>The answer may be said across a few sentences; the video pauses after the last one.</summary>
    public const int MaxEvidenceSentences = 3;
    private const int MaxEvidenceWords = 55;

    /// <summary>
    /// About one question per 50 seconds of video, so the video stops often enough to keep the
    /// student listening but not so often that it gets tiring: a 4-5 minute video gets 5-6.
    /// </summary>
    public static int QuestionCountFor(double coveredSeconds) =>
        Math.Clamp((int)Math.Round(coveredSeconds / 50.0), MinQuestions, MaxQuestions);

    /// <summary>The writer is asked for a few extra questions so the reviewer can drop weak ones.</summary>
    public static int CandidateCountFor(int questionCount) => questionCount + 3;

    /// <summary>
    /// Keeps the questions the reviewer approved. A question the reviewer did not mention is dropped:
    /// only questions that were read and approved reach students.
    /// </summary>
    public static IReadOnlyList<ListeningQuizQuestionDto> KeepApproved(
        IReadOnlyList<ListeningQuizQuestionDto> questions,
        IEnumerable<ListeningQuestionReview>? reviews)
    {
        var approved = (reviews ?? [])
            .Where(r => r is not null && r.Keep && !string.IsNullOrWhiteSpace(r.QuestionId))
            .Select(r => r.QuestionId.Trim())
            .ToHashSet(StringComparer.OrdinalIgnoreCase);
        return questions.Where(q => approved.Contains(q.Id)).ToList();
    }

    /// <summary>
    /// When more good questions are left than needed, keeps <paramref name="count"/> of them spread
    /// evenly over the video (so pauses come at regular intervals), numbered in video order.
    /// </summary>
    public static IReadOnlyList<ListeningQuizQuestionDto> PickSpread(
        IReadOnlyList<ListeningQuizQuestionDto> questions,
        int count)
    {
        var ordered = questions.OrderBy(q => q.StartSeconds).ToList();
        if (ordered.Count > count && count > 1)
        {
            var step = (ordered.Count - 1) / (double)(count - 1);
            ordered = Enumerable.Range(0, count)
                .Select(i => ordered[(int)Math.Floor(i * step + 0.5)])
                .ToList();
        }
        else if (ordered.Count > count)
        {
            ordered = ordered.Take(count).ToList();
        }
        return ordered.Select((q, i) => q with { Id = $"q{i + 1}" }).ToList();
    }

    /// <summary>The first sentences of the video up to <see cref="MaxTranscriptWords"/>.</summary>
    public static IReadOnlyList<TranscriptSentenceDto> Cover(IReadOnlyList<TranscriptSentenceDto> sentences)
    {
        var covered = new List<TranscriptSentenceDto>();
        var words = 0;
        foreach (var sentence in sentences)
        {
            words += WordCount(sentence.Text);
            if (words > MaxTranscriptWords && covered.Count > 0) break;
            covered.Add(sentence);
        }
        return covered;
    }

    public static int WordCount(string text) =>
        text.Split(' ', StringSplitOptions.RemoveEmptyEntries).Length;

    /// <summary>
    /// Keeps only questions that can be trusted: a known kind, the right number of distinct options,
    /// an answer inside the options, and evidence that is a real sentence of the covered transcript.
    /// The video stops for each question right after its evidence, so questions are put in video
    /// order and each sentence is used once (two questions on one sentence would stop it twice in a row).
    /// Multiple-choice options are shuffled (the AI tends to put the answer first) in a way that is
    /// the same every time for a video.
    /// </summary>
    public static IReadOnlyList<ListeningQuizQuestionDto> Check(
        IEnumerable<GeneratedListeningQuestion>? generated,
        IReadOnlyList<TranscriptSentenceDto> covered,
        string videoId,
        int maxQuestions)
    {
        var byId = covered.ToDictionary(s => s.Id, StringComparer.OrdinalIgnoreCase);
        var seenQuestions = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var usedEvidence = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var result = new List<ListeningQuizQuestionDto>();

        foreach (var q in generated ?? [])
        {
            if (result.Count >= maxQuestions) break;
            if (q is null) continue;

            var question = q.Question?.Trim() ?? string.Empty;
            var explanation = q.Explanation?.Trim() ?? string.Empty;
            if (question.Length is 0 or > MaxQuestionLength) continue;
            if (explanation.Length is 0 or > MaxExplanationLength) continue;
            if (!seenQuestions.Add(question)) continue;
            var window = EvidenceWindow(q.EvidenceSentenceIds, covered, byId);
            if (window is null) continue;
            if (window.Any(s => usedEvidence.Contains(s.Id))) continue;

            var kind = q.Kind?.Trim().ToLowerInvariant();
            var options = (q.Options ?? []).Select(o => o?.Trim() ?? string.Empty).ToList();
            if (q.CorrectIndex < 0 || q.CorrectIndex >= options.Count) continue;
            if (GivesAwayAnswer(question, options[q.CorrectIndex], kind)) continue;

            List<string> finalOptions;
            int correct;
            if (kind == TrueFalse)
            {
                // Accept the answer only when it is clearly True or False, then use fixed wording.
                var answer = options[q.CorrectIndex].ToLowerInvariant();
                if (options.Count != 2 || answer is not ("true" or "false")) continue;
                finalOptions = ["True", "False"];
                correct = answer == "true" ? 0 : 1;
            }
            else if (kind == MultipleChoice)
            {
                if (options.Count != 4 ||
                    options.Any(o => o.Length is 0 or > MaxOptionLength) ||
                    options.Distinct(StringComparer.OrdinalIgnoreCase).Count() != 4)
                    continue;
                (finalOptions, correct) = Shuffle(options, q.CorrectIndex, StableSeed(videoId, result.Count));
            }
            else continue;

            foreach (var s in window) usedEvidence.Add(s.Id);
            result.Add(new ListeningQuizQuestionDto(
                string.Empty,
                kind!,
                question,
                finalOptions,
                correct,
                explanation,
                string.Join(' ', window.Select(s => s.Text)),
                window[0].StartSeconds,
                window[^1].EndSeconds,
                window.Count));
        }

        return result
            .OrderBy(q => q.StartSeconds)
            .Select((q, i) => q with { Id = $"q{i + 1}" })
            .ToList();
    }

    /// <summary>
    /// The sentences the answer is said in: one to <see cref="MaxEvidenceSentences"/> sentences that exist
    /// and follow each other in the video, short enough to replay. Null when the AI's ids cannot be trusted.
    /// </summary>
    private static List<TranscriptSentenceDto>? EvidenceWindow(
        IEnumerable<string>? ids,
        IReadOnlyList<TranscriptSentenceDto> covered,
        IReadOnlyDictionary<string, TranscriptSentenceDto> byId)
    {
        var window = new List<TranscriptSentenceDto>();
        foreach (var raw in ids ?? [])
        {
            if (!byId.TryGetValue(raw?.Trim() ?? string.Empty, out var sentence)) return null;
            if (window.Contains(sentence)) return null;
            window.Add(sentence);
        }
        if (window.Count is 0 or > MaxEvidenceSentences) return null;

        var first = IndexOf(covered, window[0]);
        for (var i = 0; i < window.Count; i++)
            if (IndexOf(covered, window[i]) != first + i) return null;

        return window.Sum(s => WordCount(s.Text)) > MaxEvidenceWords ? null : window;
    }

    private static int IndexOf(IReadOnlyList<TranscriptSentenceDto> covered, TranscriptSentenceDto sentence)
    {
        for (var i = 0; i < covered.Count; i++)
            if (ReferenceEquals(covered[i], sentence) || covered[i].Id == sentence.Id) return i;
        return -1;
    }

    /// <summary>A quiz saved before evidence could span sentences has to be written again.</summary>
    public static bool IsStale(IReadOnlyList<ListeningQuizQuestionDto> questions) =>
        questions.Count == 0 || questions.Any(q => q.EvidenceSentenceCount <= 0);

    /// <summary>A multiple-choice question that already contains its answer tests nothing.</summary>
    private static bool GivesAwayAnswer(string question, string answer, string? kind) =>
        kind == MultipleChoice &&
        WordCount(answer) >= 2 &&
        question.Contains(answer.TrimEnd('.', '!', '?'), StringComparison.OrdinalIgnoreCase);

    private static (List<string> Options, int Correct) Shuffle(List<string> options, int correctIndex, int seed)
    {
        var answer = options[correctIndex];
        var random = new Random(seed);
        var shuffled = options.OrderBy(_ => random.Next()).ToList();
        return (shuffled, shuffled.IndexOf(answer));
    }

    // string.GetHashCode changes between runs, so build a seed that does not.
    private static int StableSeed(string videoId, int index)
    {
        var seed = 17;
        foreach (var c in videoId) seed = unchecked(seed * 31 + c);
        return unchecked(seed * 31 + index);
    }
}

public sealed class GetListeningQuizQueryHandler : IRequestHandler<GetListeningQuizQuery, ListeningQuizDto>
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    private readonly IApplicationDbContext _context;
    private readonly ISender _sender;
    private readonly IListeningQuizWriter _writer;
    private readonly IListeningVideoLibrary _library;
    private readonly IDateTimeService _clock;
    private readonly ICurrentUserService _currentUser;

    public GetListeningQuizQueryHandler(
        IApplicationDbContext context,
        ISender sender,
        IListeningQuizWriter writer,
        IListeningVideoLibrary library,
        IDateTimeService clock,
        ICurrentUserService currentUser)
    {
        _context = context;
        _sender = sender;
        _writer = writer;
        _library = library;
        _clock = clock;
        _currentUser = currentUser;
    }

    public async Task<ListeningQuizDto> Handle(GetListeningQuizQuery request, CancellationToken cancellationToken)
    {
        if (_library.Find(request.VideoId) is null)
            throw new NotFoundException("This video is not in the listening library.");

        var student = await _sender.Send(new GetStudentAiContextQuery(), cancellationToken);
        var level = ListeningLevel.For(student);

        var quiz = await ResolveAsync(request.VideoId, level, cancellationToken);
        await RememberOpenedAsync(request.VideoId, cancellationToken);
        return quiz;
    }

    /// <summary>
    /// Keeps the video in the student's "recent" list as soon as its quiz is ready, before it is finished.
    /// The quiz is already served, so a problem here must never fail the request.
    /// </summary>
    private async Task RememberOpenedAsync(string videoId, CancellationToken cancellationToken)
    {
        if (!_currentUser.IsAuthenticated || !long.TryParse(_currentUser.UserId, out var studentId)) return;

        try
        {
            var now = new DateTimeOffset(DateTime.SpecifyKind(_clock.UtcNow, DateTimeKind.Utc));
            var row = await _context.StudentListeningVideos
                .FirstOrDefaultAsync(v => v.StudentId == studentId && v.VideoId == videoId, cancellationToken);
            if (row is null)
                _context.StudentListeningVideos.Add(
                    new StudentListeningVideo { StudentId = studentId, VideoId = videoId, LastOpenedAt = now });
            else
                row.LastOpenedAt = now;
            await _context.SaveChangesAsync(cancellationToken);
        }
        catch (Exception) when (!cancellationToken.IsCancellationRequested)
        {
            // Opened twice at the same moment (the other request kept it) or the database hiccuped.
        }
    }

    private async Task<ListeningQuizDto> ResolveAsync(string videoId, string level, CancellationToken cancellationToken)
    {
        var saved = await FindAsync(videoId, level, cancellationToken);
        if (saved is not null && !ListeningQuizRules.IsStale(ListeningQuizReading.AllQuestions(saved)))
            return ToDto(saved, await ListeningQuizReading.VisibleQuestionsAsync(_context, saved, cancellationToken));

        // A quiz saved before evidence could span sentences is written again, on the same row (so the
        // students' results keep pointing at it). If that fails, the old quiz is still better than none.
        if (saved is not null)
        {
            try
            {
                return await RewriteAsync(videoId, level, cancellationToken);
            }
            catch (Exception) when (!cancellationToken.IsCancellationRequested)
            {
                return ToDto(saved, await ListeningQuizReading.VisibleQuestionsAsync(_context, saved, cancellationToken));
            }
        }

        var written = await WriteAsync(videoId, level, cancellationToken);
        var quiz = new ListeningQuiz { VideoId = videoId, CefrLevel = level };
        Fill(quiz, written);
        _context.ListeningQuizzes.Add(quiz);
        try
        {
            await _context.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException)
        {
            // Another student at this level started the same video at the same moment; use the quiz that was saved.
            var existing = await FindAsync(videoId, level, cancellationToken);
            if (existing is null) throw;
            return ToDto(existing, await ListeningQuizReading.VisibleQuestionsAsync(_context, existing, cancellationToken));
        }

        return ToDto(quiz, written.Questions);
    }

    private async Task<ListeningQuizDto> RewriteAsync(string videoId, string level, CancellationToken cancellationToken)
    {
        var written = await WriteAsync(videoId, level, cancellationToken);
        var quiz = await _context.ListeningQuizzes
            .FirstAsync(q => q.VideoId == videoId && q.CefrLevel == level, cancellationToken);
        Fill(quiz, written);
        await _context.SaveChangesAsync(cancellationToken);
        return ToDto(quiz, await ListeningQuizReading.VisibleQuestionsAsync(_context, quiz, cancellationToken));
    }

    private sealed record WrittenQuiz(
        string Title,
        string ChannelTitle,
        double CoveredUntilSeconds,
        bool CoversWholeVideo,
        IReadOnlyList<ListeningQuizQuestionDto> Questions);

    private void Fill(ListeningQuiz quiz, WrittenQuiz written)
    {
        quiz.Title = Truncate(written.Title, 300);
        quiz.ChannelTitle = Truncate(written.ChannelTitle, 200);
        quiz.CoveredUntilSeconds = written.CoveredUntilSeconds;
        quiz.CoversWholeVideo = written.CoversWholeVideo;
        quiz.QuestionsJson = JsonSerializer.Serialize(written.Questions, Json);
        quiz.CreatedAt = new DateTimeOffset(DateTime.SpecifyKind(_clock.UtcNow, DateTimeKind.Utc));
    }

    /// <summary>Asks the AI for questions at the level, checks them, has a second reading drop weak ones.</summary>
    private async Task<WrittenQuiz> WriteAsync(string videoId, string level, CancellationToken cancellationToken)
    {
        // The same saved transcript the read-along shows.
        var transcript = await _sender.Send(new GetVideoTranscriptQuery(videoId), cancellationToken);
        if (transcript.Sentences.Count < ListeningQuizRules.MinSentences)
            throw new ConflictException("This video is too short for a quiz. Try a longer video.");

        var covered = ListeningQuizRules.Cover(transcript.Sentences);
        var count = ListeningQuizRules.QuestionCountFor(covered[^1].EndSeconds - covered[0].StartSeconds);

        // Write a few more than needed, drop malformed ones, let a strict second reading drop the
        // weak ones, then keep the right number spread over the video.
        var candidates = ListeningQuizRules.CandidateCountFor(count);
        var generated = await _writer.GenerateAsync(transcript.Title, covered, candidates, level, cancellationToken);
        var wellFormed = ListeningQuizRules.Check(generated, covered, videoId, candidates);
        if (wellFormed.Count < ListeningQuizRules.MinValidQuestions) throw NoGoodQuestions();

        var reviews = await _writer.ReviewAsync(transcript.Title, covered, wellFormed, level, cancellationToken);
        var approved = ListeningQuizRules.KeepApproved(wellFormed, reviews);
        if (approved.Count < ListeningQuizRules.MinValidQuestions) throw NoGoodQuestions();

        return new WrittenQuiz(
            transcript.Title,
            transcript.ChannelTitle,
            covered[^1].EndSeconds,
            covered.Count == transcript.Sentences.Count,
            ListeningQuizRules.PickSpread(approved, count));
    }

    private static ConflictException NoGoodQuestions() =>
        new("We could not write good questions for this video. Please try again later.");

    private Task<ListeningQuiz?> FindAsync(string videoId, string level, CancellationToken cancellationToken) =>
        _context.ListeningQuizzes.AsNoTracking()
            .FirstOrDefaultAsync(q => q.VideoId == videoId && q.CefrLevel == level, cancellationToken);

    private static ListeningQuizDto ToDto(ListeningQuiz quiz, IReadOnlyList<ListeningQuizQuestionDto> questions) => new(
        quiz.VideoId,
        quiz.Title,
        quiz.ChannelTitle,
        quiz.CoveredUntilSeconds,
        quiz.CoversWholeVideo,
        questions,
        quiz.CefrLevel);

    private static string Truncate(string value, int max) =>
        string.IsNullOrEmpty(value) || value.Length <= max ? value ?? string.Empty : value[..max];
}
