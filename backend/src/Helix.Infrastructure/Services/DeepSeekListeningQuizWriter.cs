using System.Text.Json;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiPractice.DTOs;
using Helix.Infrastructure.Options;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace Helix.Infrastructure.Services;

/// <summary>
/// Writes and reviews listening comprehension questions with DeepSeek, pitched at the student's CEFR level. Both calls
/// are text in, JSON out; the caller checks every question against the transcript before a student sees it.
/// </summary>
public sealed class DeepSeekListeningQuizWriter : IListeningQuizWriter
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    private readonly HttpClient _http;
    private readonly DeepSeekOptions _options;
    private readonly ILogger<DeepSeekListeningQuizWriter> _logger;

    public DeepSeekListeningQuizWriter(
        HttpClient http, IOptions<DeepSeekOptions> options, ILogger<DeepSeekListeningQuizWriter> logger)
    {
        _http = http;
        _options = options.Value;
        _logger = logger;
    }

    public async Task<IReadOnlyList<GeneratedListeningQuestion>> GenerateAsync(
        string videoTitle,
        IReadOnlyList<TranscriptSentenceDto> sentences,
        int questionCount,
        string cefrLevel,
        IReadOnlyList<string> avoidQuestions,
        CancellationToken cancellationToken = default)
    {
        var transcript = string.Join("\n", sentences.Select(s =>
            $"[{s.Id} {(int)s.StartSeconds / 60}:{(int)s.StartSeconds % 60:00}] {s.Text}"));
        // Fixed instructions first (DeepSeek caches a repeated prefix); the level, title and transcript change.
        var prompt = $"""
            {GeneratePrompt}

            Student level: {cefrLevel}
            {LevelGuidance(cefrLevel)}

            Video title: {videoTitle}
            Write exactly {questionCount} questions.
            {AvoidSection(avoidQuestions)}
            Transcript:
            {transcript}
            """;

        var reply = await SendAsync<GeneratedQuestions>(DeepSeekTask.Listening, prompt, "write", cancellationToken);
        return reply.Questions ?? [];
    }

    public async Task<IReadOnlyList<ListeningQuestionReview>> ReviewAsync(
        string videoTitle,
        IReadOnlyList<TranscriptSentenceDto> sentences,
        IReadOnlyList<ListeningQuizQuestionDto> questions,
        string cefrLevel,
        CancellationToken cancellationToken = default)
    {
        var transcript = string.Join("\n", sentences.Select(s => $"[{s.Id}] {s.Text}"));
        var items = questions.Select(q => new
        {
            questionId = q.Id,
            question = q.Question,
            options = q.Options,
            markedAnswer = q.Options[q.CorrectIndex],
            evidence = q.EvidenceText
        });
        var prompt = $"""
            {ReviewPrompt}

            Student level: {cefrLevel}
            {LevelGuidance(cefrLevel)}

            Video title: {videoTitle}

            Transcript:
            {transcript}

            Questions:
            {JsonSerializer.Serialize(items, Json)}
            """;

        var reply = await SendAsync<QuestionReviews>(DeepSeekTask.Review, prompt, "review", cancellationToken);
        return reply.Reviews ?? [];
    }

    private async Task<T> SendAsync<T>(DeepSeekTask task, string prompt, string step, CancellationToken cancellationToken)
        where T : class
    {
        DeepSeekReply reply;
        try
        {
            reply = await DeepSeekChat.SendJsonAsync(_http, _options, task, prompt, cancellationToken);
        }
        catch (OperationCanceledException) when (!cancellationToken.IsCancellationRequested)
        {
            _logger.LogWarning("DeepSeek timed out while asked to {Step} a listening quiz.", step);
            throw Unavailable("AI_TIMEOUT");
        }

        if (reply.Text is null)
        {
            _logger.LogWarning("DeepSeek could not {Step} a listening quiz: {Code}.", step, reply.ErrorCode);
            throw reply.ErrorCode == "CATALOG_AI_RATE_LIMITED"
                ? new AiQuotaExceededException(
                    "The AI is busy right now. Please try again in a minute.", AiQuotaExceededException.RateLimitCode)
                : Unavailable(reply.ErrorCode ?? "AI_UNAVAILABLE");
        }

        try
        {
            return JsonSerializer.Deserialize<T>(reply.Text, Json) ?? throw new JsonException("Empty answer.");
        }
        catch (JsonException ex)
        {
            _logger.LogWarning(ex, "DeepSeek answered a listening quiz {Step} request with JSON that cannot be read.", step);
            throw Unavailable("CATALOG_AI_INVALID_OUTPUT");
        }
    }

    /// <summary>
    /// The student's last try at this video, so a new try asks about other points or from another angle instead of
    /// repeating the same questions.
    /// </summary>
    internal static string AvoidSection(IReadOnlyList<string> avoidQuestions) =>
        avoidQuestions.Count == 0
            ? string.Empty
            : "The student already answered these questions about this video last time. Do not ask them again, not even " +
              "reworded. Prefer other key points of the video; if you must use the same point, ask about a different " +
              "detail or from a different angle:\n" + string.Join("\n", avoidQuestions.Select(q => $"- {q}")) + "\n";

    private static ServiceUnavailableException Unavailable(string code) =>
        new("We could not write questions for this video right now. Please try again in a moment.", code);

    /// <summary>What questions should look like for a level, so a beginner and an advanced student get different quizzes.</summary>
    internal static string LevelGuidance(string cefrLevel) => cefrLevel switch
    {
        "A1" or "A2" => """
            Level guidance (beginner): ask only about things the speakers say clearly and directly: the main topic,
            simple facts, likes and dislikes, what someone did or will do. No inference. Use very short questions and
            options with common everyday English words (A1-A2 vocabulary; still English, never Vietnamese) and simple
            present or past tense. Prefer more
            true_false questions (about half).
            """,
        "B1" => """
            Level guidance (intermediate): ask about the main idea, key facts, reasons and results, and examples the
            speakers give. A little simple inference is fine when the transcript makes it clear. Use plain B1 English
            in questions and options; about one third true_false.
            """,
        _ => """
            Level guidance (upper-intermediate to advanced): go beyond facts. Include questions about the speaker's
            opinion or attitude, why something happens, what an example is meant to show, how two ideas are connected,
            and what the speaker implies. Wrong options should be close misunderstandings that need careful listening
            to rule out. Use natural B2-C1 English; about one quarter true_false.
            """
    };

    internal const string GeneratePrompt = """
        You write listening comprehension questions for a Vietnamese learner of English about a YouTube video. You get
        only its transcript, split into numbered sentences with the time they are said, like [s12 1:05]. The video
        pauses after the sentence that answers each question, so the student answers while watching. Pitch the
        questions at the student level given below.

        First find the key points of the video: its main message, the important facts, reasons, results, examples and
        the speaker's opinions. Then write one question per key point.

        A good question:
        - checks that the student understood something that matters for the video's message;
        - can only be answered by listening: common sense or general knowledge is not enough;
        - is answered clearly by one sentence, or by two or three CONSECUTIVE sentences, of the transcript. Put their
          ids (for example ["s12", "s13"]) in evidenceSentenceIds, in video order. Use as few sentences as possible,
          never more than 3, never skipping one in the middle;
        - has exactly one correct answer, so a careful listener cannot argue for another option;
        - has its answer written IN the evidence sentences: the name, reason, number or idea behind the correct option
          (or the fact a true/false statement is about) must be said there. If the speaker says it a sentence earlier
          or later, include that sentence too. The video pauses after the LAST evidence sentence, so do not add
          sentences that come after the answer has been given.

        Never write:
        - trivia: a single word, an exact number or date that does not matter, a name said once in passing, or how
          something was worded;
        - trick questions, double negatives, or "Which is NOT ..." questions;
        - questions whose answer is in the question itself, or that give away a later answer;
        - questions about the title, the speaker's appearance, music or anything not said.

        Format:
        - Mix "multiple_choice" and "true_false" as the level guidance says. Include one or two questions about the
          main idea.
        - multiple_choice: exactly 4 short options, exactly one correct. Wrong options should use ideas from the video
          or close misunderstandings of it, but be clearly wrong.
        - true_false: options are exactly ["True", "False"]. A false statement must change something important.
        - correctIndex is the 0-based position of the correct option.
        - Spread the questions evenly over the whole video. Each question uses a different evidence sentence. Keep
          them in video order.
        - Language: "question" and every option MUST be in English, at every level: this is English listening
          practice, so never translate them. Only "explanation" is in Vietnamese.
        - explanation: one or two short sentences in Vietnamese saying why the answer is right, based on what the
          speaker said.

        Answer with one JSON object and nothing else:
        {"questions": [{"kind": "multiple_choice" or "true_false", "question": string, "options": [string, ...],
          "correctIndex": number, "evidenceSentenceIds": [string, ...], "explanation": string}, ...]}
        """;

    internal const string ReviewPrompt = """
        You are a strict reviewer of listening comprehension questions for a Vietnamese learner of English. You get a
        video transcript and questions written about it, each with its marked answer and the sentences that are
        supposed to answer it.

        Keep a question only if ALL of these are true:
        1. The marked answer is correct according to the transcript, and the evidence text (one to three sentences)
           really states it. If the answer only appears in a sentence outside the evidence, reject it.
        2. Exactly one option is correct; no other option could also be defended.
        3. It checks something that matters for understanding the video, not trivia.
        4. It cannot be answered by common sense or general knowledge without listening.
        5. It is clear, not a trick, does not contain its own answer, and its wording suits the student level below
           (a beginner must be able to read it; an advanced student should not find it trivially easy).
        6. The question and all its options are written in English (reject any that are in Vietnamese).

        Answer with one JSON object and nothing else, one item per question in the same order:
        {"reviews": [{"questionId": string, "keep": true or false, "reason": short English reason}, ...]}
        """;

    private sealed record GeneratedQuestions(List<GeneratedListeningQuestion>? Questions);

    private sealed record QuestionReviews(List<ListeningQuestionReview>? Reviews);
}
