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
/// Comprehension questions for a library video, written by Gemini from the video's saved transcript each time the
/// student starts it, pitched at the student's current LISTENING level (<see cref="ListeningLevel"/>). How many questions
/// and how hard they are is drawn at random around that level (<see cref="ListeningQuizPlanner"/>). The questions are not saved: the answer key goes
/// back with the quiz as a protected token (<see cref="IListeningAnswerKeyProtector"/>) so the attempt is still graded
/// by the server.
/// </summary>
/// <remarks>
/// <c>PreviousQuestions</c> are the questions of the student's last try at this video (kept by their browser), so the
/// AI can ask about other points instead of repeating them.
/// </remarks>
public sealed record GetListeningQuizQuery(
    string VideoId,
    IReadOnlyList<string>? PreviousQuestions = null) : IRequest<ListeningQuizDto>;

public sealed class GetListeningQuizQueryValidator : AbstractValidator<GetListeningQuizQuery>
{
    public GetListeningQuizQueryValidator()
    {
        RuleFor(x => x.VideoId)
            .NotEmpty()
            .Matches("^[A-Za-z0-9_-]{11}$")
            .WithMessage("That is not a YouTube video id.");
        RuleFor(x => x.PreviousQuestions)
            .Must(q => q is null || q.Count <= ListeningQuizRules.MaxPreviousQuestions)
            .WithMessage("Too many previous questions.");
        RuleForEach(x => x.PreviousQuestions).MaximumLength(300);
    }
}

public static class ListeningQuizRules
{
    /// <summary>About 12 minutes of speech; longer videos are quizzed on their first part only.</summary>
    public const int MaxTranscriptWords = 1800;
    public const int MinSentences = 5;
    public const int MinValidQuestions = 3;

    public const string MultipleChoice = "multiple_choice";
    public const string TrueFalse = "true_false";

    private const int MaxQuestionLength = 300;
    private const int MaxOptionLength = 150;
    private const int MaxExplanationLength = 600;

    /// <summary>At most this many questions of the last try are sent back to be avoided.</summary>
    public const int MaxPreviousQuestions = 10;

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

    /// <summary>
    /// True for text with letters only Vietnamese uses (đ, ă, â-with-tone, ơ, ư and the tone-marked vowels of the
    /// Latin Extended Additional block). English, even with a borrowed "café", has none of them.
    /// </summary>
    public static bool LooksVietnamese(string? text) =>
        !string.IsNullOrEmpty(text) && text.Any(c =>
            c is 'đ' or 'Đ' or 'ă' or 'Ă' or 'ơ' or 'Ơ' or 'ư' or 'Ư' || c is >= 'Ạ' and <= 'ỹ');

    /// <summary>Lower case, letters and digits only: "Why does Neil like dolphins?" equals "why does neil like dolphins".</summary>
    public static string Normalize(string? text) =>
        new((text ?? string.Empty).ToLowerInvariant().Where(char.IsLetterOrDigit).ToArray());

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
            // This is English listening practice: a question or option the AI wrote in Vietnamese is useless. Checked
            // before the duplicate check, so a rejected question does not hide a good one with the same wording.
            if (LooksVietnamese(question) || (q.Options ?? []).Any(LooksVietnamese)) continue;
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
    private readonly IApplicationDbContext _context;
    private readonly ISender _sender;
    private readonly IListeningQuizWriter _writer;
    private readonly IListeningVideoLibrary _library;
    private readonly IListeningAnswerKeyProtector _keys;
    private readonly IDateTimeService _clock;
    private readonly ICurrentUserService _currentUser;
    private readonly Random _random;

    /// <param name="random">Draws the quiz's size and difficulty; tests pass a seeded one.</param>
    public GetListeningQuizQueryHandler(
        IApplicationDbContext context,
        ISender sender,
        IListeningQuizWriter writer,
        IListeningVideoLibrary library,
        IListeningAnswerKeyProtector keys,
        IDateTimeService clock,
        ICurrentUserService currentUser,
        Random? random = null)
    {
        _random = random ?? Random.Shared;
        _context = context;
        _sender = sender;
        _writer = writer;
        _library = library;
        _keys = keys;
        _clock = clock;
        _currentUser = currentUser;
    }

    public async Task<ListeningQuizDto> Handle(GetListeningQuizQuery request, CancellationToken cancellationToken)
    {
        var video = _library.Find(request.VideoId)
            ?? throw new NotFoundException("This video is not in the listening library.");

        var student = await _sender.Send(new GetStudentAiContextQuery(), cancellationToken);
        var level = ListeningLevel.For(student);
        var studentId = StudentId();

        var previous = (request.PreviousQuestions ?? [])
            .Select(q => q?.Trim() ?? string.Empty)
            .Where(q => q.Length > 0)
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .Take(ListeningQuizRules.MaxPreviousQuestions)
            .ToList();
        var written = await WriteAsync(request.VideoId, level, previous, cancellationToken);
        var token = _keys.Protect(new ListeningAnswerKey(
            request.VideoId,
            studentId,
            level,
            written.Questions.Select(q => new ListeningAnswerKeyItem(q.Id, q.CorrectIndex)).ToList()));

        await RememberOpenedAsync(studentId, request.VideoId, cancellationToken);
        return new ListeningQuizDto(
            request.VideoId,
            video.Title,
            video.ChannelTitle,
            written.CoveredUntilSeconds,
            written.CoversWholeVideo,
            written.Questions,
            level,
            token);
    }

    private long? StudentId() =>
        _currentUser.IsAuthenticated && long.TryParse(_currentUser.UserId, out var id) ? id : null;

    /// <summary>
    /// Keeps the video in the student's "recent" list as soon as its quiz is ready, before it is finished.
    /// The quiz is already written, so a problem here must never fail the request.
    /// </summary>
    private async Task RememberOpenedAsync(long? studentId, string videoId, CancellationToken cancellationToken)
    {
        if (studentId is not { } id) return;

        try
        {
            var now = new DateTimeOffset(DateTime.SpecifyKind(_clock.UtcNow, DateTimeKind.Utc));
            var row = await _context.StudentListeningVideos
                .FirstOrDefaultAsync(v => v.StudentId == id && v.VideoId == videoId, cancellationToken);
            if (row is null)
                _context.StudentListeningVideos.Add(
                    new StudentListeningVideo { StudentId = id, VideoId = videoId, LastOpenedAt = now });
            else
                row.LastOpenedAt = now;
            await _context.SaveChangesAsync(cancellationToken);
        }
        catch (Exception) when (!cancellationToken.IsCancellationRequested)
        {
            // Opened twice at the same moment (the other request kept it) or the database hiccuped.
        }
    }

    private sealed record WrittenQuiz(
        double CoveredUntilSeconds,
        bool CoversWholeVideo,
        IReadOnlyList<ListeningQuizQuestionDto> Questions);

    /// <summary>Asks the AI for questions at the level, checks them, has a second reading drop weak ones.</summary>
    private async Task<WrittenQuiz> WriteAsync(
        string videoId, string level, IReadOnlyList<string> previous, CancellationToken cancellationToken)
    {
        // The same saved transcript the read-along shows.
        var transcript = await _sender.Send(new GetVideoTranscriptQuery(videoId), cancellationToken);
        if (transcript.Sentences.Count < ListeningQuizRules.MinSentences)
            throw new ConflictException("This video is too short for a quiz. Try a longer video.");

        var covered = ListeningQuizRules.Cover(transcript.Sentences);
        // How many questions and how hard is drawn at random around the student's listening level, so every start differs.
        var plan = ListeningQuizPlanner.Create(level, covered[^1].EndSeconds - covered[0].StartSeconds, _random);
        var count = plan.QuestionCount;

        // Write a few more than needed, drop malformed ones, let a strict second reading drop the
        // weak ones, then keep the right number spread over the video.
        var candidates = plan.CandidateCount;
        var generated = await _writer.GenerateAsync(transcript.Title, covered, candidates, level, plan.Mix, previous, cancellationToken);
        // A question asked word for word last time is dropped: the student already knows its answer.
        var asked = previous.Select(ListeningQuizRules.Normalize).ToHashSet();
        var fresh = generated.Where(q => q is not null && !asked.Contains(ListeningQuizRules.Normalize(q.Question))).ToList();
        var wellFormed = ListeningQuizRules.Check(fresh, covered, videoId, candidates);
        if (wellFormed.Count < ListeningQuizRules.MinValidQuestions) throw NoGoodQuestions();

        var reviews = await _writer.ReviewAsync(transcript.Title, covered, wellFormed, level, cancellationToken);
        var approved = ListeningQuizRules.KeepApproved(wellFormed, reviews);
        if (approved.Count < ListeningQuizRules.MinValidQuestions) throw NoGoodQuestions();

        return new WrittenQuiz(
            covered[^1].EndSeconds,
            covered.Count == transcript.Sentences.Count,
            ListeningQuizRules.PickSpread(approved, count));
    }

    private static ConflictException NoGoodQuestions() =>
        new("We could not write good questions for this video. Please try again.");
}
