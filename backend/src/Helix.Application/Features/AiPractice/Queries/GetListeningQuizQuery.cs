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

    /// <summary>Four options about what the speaker means; one is right.</summary>
    public const string MultipleChoice = "multiple_choice";
    /// <summary>Which of four words that sound alike the speaker said, in the sentence just heard with that word blanked.</summary>
    public const string WordChoice = "word_choice";
    /// <summary>The sentence just heard with one or two words blanked: the student types them.</summary>
    public const string GapFill = "gap_fill";
    /// <summary>The student types the whole short sentence just heard.</summary>
    public const string Dictation = "dictation";
    /// <summary>Three things the speaker just said, shuffled: the student puts them in the order they were said.</summary>
    public const string Order = "order";
    /// <summary>
    /// No longer written: with a second try, the one option left was always the answer. Quizzes and answer keys written
    /// before may still have it (they are graded without a second try).
    /// </summary>
    public const string LegacyTrueFalse = "true_false";

    /// <summary>Kinds where the student chooses one option (null: a key written before there were other kinds).</summary>
    public static bool IsChoice(string? kind) => kind is null or MultipleChoice or WordChoice or LegacyTrueFalse;

    private const int MaxQuestionLength = 300;
    private const int MaxOptionLength = 150;
    private const int MaxExplanationLength = 600;

    /// <summary>A word-choice option is a word or a short phrase.</summary>
    private const int MaxWordOptionLength = 40;
    private const int MaxWordOptionWords = 3;

    /// <summary>At most this many words are blanked in a gap-fill sentence.</summary>
    public const int MaxGaps = 2;
    /// <summary>A gap-fill or dictation sentence has at least this many words (a sentence, not a fragment).</summary>
    public const int MinSentenceWords = 4;
    /// <summary>A dictation sentence is short enough to hold in mind and type.</summary>
    public const int MaxDictationWords = 15;
    /// <summary>An order question has this many items, one per evidence sentence.</summary>
    public const int OrderItems = 3;

    /// <summary>What stands in the gap text for a missing word.</summary>
    public const string Blank = "_____";

    /// <summary>At most this many questions of the last try are sent back to be avoided.</summary>
    public const int MaxPreviousQuestions = 10;
    private const int LabelEvidenceLength = 200;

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
    /// How a question is listed among "the student's last try", which is sent back to the AI on the next start and used
    /// to drop a repeat. A multiple-choice question is its own wording; the other kinds have a fixed wording, so they are
    /// told apart by the sentence they are about. The browser builds the same label (listeningAnswers.ts).
    /// </summary>
    public static string PreviousLabel(ListeningQuizQuestionDto q) => q.Kind switch
    {
        WordChoice => $"Which word was said in \"{Clip(q.EvidenceText)}\"",
        GapFill => $"Missing words in \"{Clip(q.EvidenceText)}\"",
        Dictation => $"Dictation of \"{Clip(q.EvidenceText)}\"",
        Order => $"Order of \"{Clip(q.EvidenceText)}\"",
        _ => q.Question
    };

    private static string Clip(string text) => text.Length <= LabelEvidenceLength ? text : text[..LabelEvidenceLength];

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

    /// <summary>What a kind adds to the question, before the evidence it shares with every kind is attached.</summary>
    private sealed record Built(
        string Kind,
        string Question,
        IReadOnlyList<string> Options,
        int CorrectIndex,
        string? GapText = null,
        IReadOnlyList<string>? Answers = null,
        IReadOnlyList<int>? CorrectOrder = null);

    /// <summary>
    /// Keeps only questions that can be trusted: a known kind built exactly as that kind needs (see the builders below),
    /// an explanation, nothing in Vietnamese, and evidence that is real consecutive sentences of the covered transcript.
    /// The video stops for each question right after its evidence, so questions are put in video order and each sentence
    /// is used once (two questions on one sentence would stop it twice in a row). Options are shuffled (the AI tends to
    /// put the answer first) in a way that is the same every time for a video. True/false is no longer accepted.
    /// </summary>
    /// <param name="allowDictation">False for automatic captions: their words cannot be trusted enough to grade typing against.</param>
    public static IReadOnlyList<ListeningQuizQuestionDto> Check(
        IEnumerable<GeneratedListeningQuestion>? generated,
        IReadOnlyList<TranscriptSentenceDto> covered,
        string videoId,
        int maxQuestions,
        bool allowDictation = true)
    {
        var byId = covered.ToDictionary(s => s.Id, StringComparer.OrdinalIgnoreCase);
        var seenQuestions = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var usedEvidence = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var result = new List<ListeningQuizQuestionDto>();

        foreach (var q in generated ?? [])
        {
            if (result.Count >= maxQuestions) break;
            if (q is null) continue;

            var kind = q.Kind?.Trim().ToLowerInvariant();
            var explanation = q.Explanation?.Trim() ?? string.Empty;
            if (explanation.Length is 0 or > MaxExplanationLength) continue;
            var options = (q.Options ?? []).Select(o => o?.Trim() ?? string.Empty).ToList();
            // This is English listening practice: a question, option or word the AI wrote in Vietnamese is useless.
            if (LooksVietnamese(q.Question) || options.Any(LooksVietnamese) || (q.AnswerWords ?? []).Any(LooksVietnamese))
                continue;
            var window = EvidenceWindow(q.EvidenceSentenceIds, covered, byId);
            if (window is null) continue;
            if (window.Any(s => usedEvidence.Contains(s.Id))) continue;

            var seed = StableSeed(videoId, result.Count);
            var built = kind switch
            {
                MultipleChoice => BuildMultipleChoice(q.Question, options, q.CorrectIndex, seed),
                WordChoice => BuildWordChoice(options, q.CorrectIndex, window, seed),
                GapFill => BuildGapFill(q.AnswerWords, window),
                Dictation when allowDictation => BuildDictation(window),
                Order => BuildOrder(options, q.OptionSentenceIds, window, seed),
                _ => null
            };
            if (built is null) continue;
            // Two multiple-choice questions with one wording would be the same question twice.
            if (built.Kind == MultipleChoice && !seenQuestions.Add(built.Question)) continue;

            foreach (var s in window) usedEvidence.Add(s.Id);
            result.Add(new ListeningQuizQuestionDto(
                string.Empty,
                built.Kind,
                built.Question,
                built.Options,
                built.CorrectIndex,
                explanation,
                string.Join(' ', window.Select(s => s.Text)),
                window[0].StartSeconds,
                window[^1].EndSeconds,
                window.Count,
                built.GapText,
                built.Answers,
                built.CorrectOrder));
        }

        return result
            .OrderBy(q => q.StartSeconds)
            .Select((q, i) => q with { Id = $"q{i + 1}" })
            .ToList();
    }

    /// <summary>Four distinct short options, one right, and a question that does not contain its own answer.</summary>
    private static Built? BuildMultipleChoice(string? rawQuestion, List<string> options, int correctIndex, int seed)
    {
        var question = rawQuestion?.Trim() ?? string.Empty;
        if (question.Length is 0 or > MaxQuestionLength) return null;
        if (options.Count != 4 ||
            options.Any(o => o.Length is 0 or > MaxOptionLength) ||
            options.Distinct(StringComparer.OrdinalIgnoreCase).Count() != 4)
            return null;
        if (correctIndex is < 0 or >= 4) return null;
        if (GivesAwayAnswer(question, options[correctIndex])) return null;
        var (shuffled, correct) = Shuffle(options, correctIndex, seed);
        return new Built(MultipleChoice, question, shuffled, correct);
    }

    /// <summary>
    /// Four distinct words or short phrases. The right one is said in the one evidence sentence (it becomes the gap) and
    /// no wrong one is, or it would be right too.
    /// </summary>
    private static Built? BuildWordChoice(List<string> options, int correctIndex, List<TranscriptSentenceDto> window, int seed)
    {
        if (window.Count != 1 || options.Count != 4 || correctIndex is < 0 or >= 4) return null;
        var tokens = options.Select(ListeningTextAnswers.Tokens).ToList();
        if (options.Any(o => o.Length is 0 or > MaxWordOptionLength) ||
            tokens.Any(t => t.Count is 0 or > MaxWordOptionWords) ||
            tokens.Select(t => string.Join(' ', t)).Distinct().Count() != 4)
            return null;

        var sentence = window[0].Text;
        var gapText = BlankPhrase(sentence, tokens[correctIndex]);
        if (gapText is null) return null;
        var spoken = ListeningTextAnswers.Tokens(sentence);
        if (tokens.Where((_, i) => i != correctIndex).Any(t => ContainsRun(spoken, t))) return null;

        var (shuffled, correct) = Shuffle(options, correctIndex, seed);
        var question = tokens[correctIndex].Count == 1
            ? "Which word did you hear in the gap?"
            : "Which words did you hear in the gap?";
        return new Built(WordChoice, question, shuffled, correct, gapText);
    }

    /// <summary>One sentence of a few words, with one or two of its words (each said as one word) blanked in order.</summary>
    private static Built? BuildGapFill(IEnumerable<string>? answerWords, List<TranscriptSentenceDto> window)
    {
        if (window.Count != 1) return null;
        var words = (answerWords ?? []).Select(w => w?.Trim() ?? string.Empty).ToList();
        if (words.Count is 0 or > MaxGaps) return null;
        var sentence = window[0].Text;
        if (ListeningTextAnswers.Words(sentence).Count < MinSentenceWords) return null;

        var blanked = BlankWords(sentence, words);
        if (blanked is null) return null;
        var question = words.Count == 1
            ? "Type the missing word you heard."
            : $"Type the {words.Count} missing words you heard.";
        return new Built(GapFill, question, [], -1, blanked.Value.GapText, blanked.Value.Answers);
    }

    /// <summary>One sentence, short enough to hold in mind and type.</summary>
    private static Built? BuildDictation(List<TranscriptSentenceDto> window)
    {
        if (window.Count != 1) return null;
        var words = ListeningTextAnswers.Tokens(window[0].Text).Count;
        if (words is < MinSentenceWords or > MaxDictationWords) return null;
        return new Built(Dictation, "Type the sentence you heard.", [], -1, Answers: [window[0].Text]);
    }

    /// <summary>
    /// Three distinct items, each restating a different one of the three evidence sentences. The right order is the
    /// order of those sentences; the items are shown shuffled, never already in that order.
    /// </summary>
    private static Built? BuildOrder(
        List<string> options, IEnumerable<string>? optionSentenceIds, List<TranscriptSentenceDto> window, int seed)
    {
        if (window.Count != OrderItems || options.Count != OrderItems) return null;
        if (options.Any(o => o.Length is 0 or > MaxOptionLength) ||
            options.Distinct(StringComparer.OrdinalIgnoreCase).Count() != OrderItems)
            return null;
        var ids = (optionSentenceIds ?? []).Select(i => i?.Trim() ?? string.Empty).ToList();
        var position = window.Select((s, i) => (s.Id, i)).ToDictionary(x => x.Id, x => x.i, StringComparer.OrdinalIgnoreCase);
        if (ids.Count != OrderItems || !ids.All(position.ContainsKey) ||
            ids.Select(i => position[i]).Distinct().Count() != OrderItems)
            return null;

        var random = new Random(seed);
        // shown[k]: the item (as the AI listed it) at place k on the page.
        var shown = Enumerable.Range(0, OrderItems).OrderBy(_ => random.Next()).ToList();
        if (shown.Select(i => position[ids[i]]).SequenceEqual(Enumerable.Range(0, OrderItems)))
            shown = [.. shown.Skip(1), shown[0]];
        var placeOf = shown.Select((item, place) => (item, place)).ToDictionary(x => x.item, x => x.place);
        var correctOrder = Enumerable.Range(0, OrderItems)
            .OrderBy(item => position[ids[item]])
            .Select(item => placeOf[item])
            .ToList();
        return new Built(Order, "Put these in the order the speaker says them.",
            shown.Select(i => options[i]).ToList(), -1, CorrectOrder: correctOrder);
    }

    /// <summary>The sentence with the first run of words that reads as <paramref name="phrase"/> blanked; null when it is not said.</summary>
    private static string? BlankPhrase(string sentence, IReadOnlyList<string> phrase)
    {
        var words = ListeningTextAnswers.Words(sentence);
        for (var i = 0; i < words.Count; i++)
        {
            var heard = new List<string>();
            for (var j = i; j < words.Count && heard.Count < phrase.Count; j++)
            {
                heard.AddRange(words[j].Tokens);
                if (heard.SequenceEqual(phrase))
                {
                    var from = words[i].Index;
                    var to = words[j].Index + words[j].Length;
                    return sentence[..from] + Blank + sentence[to..];
                }
            }
        }
        return null;
    }

    /// <summary>
    /// Blanks each wanted word in order (a word said as one token: no contraction), and gives the words as written in the
    /// transcript. A gap is a real word of three letters or more, or a number, never "a" or "of".
    /// </summary>
    private static (string GapText, IReadOnlyList<string> Answers)? BlankWords(string sentence, IReadOnlyList<string> wanted)
    {
        var words = ListeningTextAnswers.Words(sentence);
        var picked = new List<SpokenWord>();
        var from = 0;
        foreach (var raw in wanted)
        {
            var tokens = ListeningTextAnswers.Tokens(raw);
            if (tokens.Count != 1) return null;
            var token = tokens[0];
            if (!(token.All(char.IsDigit) || (token.Length >= 3 && token.Any(char.IsLetter)))) return null;
            var at = -1;
            for (var i = from; i < words.Count; i++)
            {
                if (words[i].Tokens.Count == 1 && words[i].Tokens[0] == token)
                {
                    at = i;
                    break;
                }
            }
            if (at < 0) return null;
            picked.Add(words[at]);
            from = at + 1;
        }

        var text = sentence;
        foreach (var word in Enumerable.Reverse(picked))
            text = text[..word.Index] + Blank + text[(word.Index + word.Length)..];
        return (text, picked.Select(w => w.Text).ToList());
    }

    private static bool ContainsRun(IReadOnlyList<string> spoken, IReadOnlyList<string> run)
    {
        for (var i = 0; i + run.Count <= spoken.Count; i++)
            if (spoken.Skip(i).Take(run.Count).SequenceEqual(run)) return true;
        return false;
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
    private static bool GivesAwayAnswer(string question, string answer) =>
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
            written.Questions.Select(q => new ListeningAnswerKeyItem(
                q.Id, q.CorrectIndex, q.Options.Count, q.Kind, q.Answers, q.CorrectOrder)).ToList(),
            // One quiz is saved at most once: submitting the same token again returns the first result.
            Guid.NewGuid().ToString("N")));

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
        // Typing is graded against the transcript word for word, which automatic captions cannot be trusted for.
        var allowDictation = !transcript.IsAutoGenerated;
        var kinds = allowDictation ? plan.Kinds : plan.Kinds.WithoutDictation();
        var generated = await _writer.GenerateAsync(
            transcript.Title, covered, candidates, level, plan.Mix, kinds, previous, cancellationToken);
        // A question asked last time is dropped: the student already knows its answer. Questions are compared by the
        // label the browser kept for them (their wording, or the sentence for the kinds with a fixed wording).
        var asked = previous.Select(ListeningQuizRules.Normalize).ToHashSet();
        var wellFormed = ListeningQuizRules.Check(generated, covered, videoId, candidates, allowDictation)
            .Where(q => !asked.Contains(ListeningQuizRules.Normalize(ListeningQuizRules.PreviousLabel(q))))
            .ToList();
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
