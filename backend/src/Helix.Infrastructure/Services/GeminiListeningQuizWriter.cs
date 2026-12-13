using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiPractice.Common;
using Helix.Application.Features.AiPractice.DTOs;
using Helix.Application.Features.AiPractice.Queries.GetListeningQuiz;
using Helix.Domain.Enums;
using Helix.Infrastructure.Options;
using Helix.Infrastructure.Services.AiUsage;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace Helix.Infrastructure.Services;

/// <summary>
/// Writes and reviews listening questions (several kinds, see ListeningQuizRules) with Gemini, pitched at the student's CEFR level. Both calls are
/// text in, JSON out; the caller checks every question against the transcript before a student sees it.
/// </summary>
public sealed class GeminiListeningQuizWriter : IListeningQuizWriter
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    private readonly HttpClient _http;
    private readonly GeminiOptions _options;
    private readonly ILogger<GeminiListeningQuizWriter> _logger;
    private readonly IAiUsageTracker _usage;

    public GeminiListeningQuizWriter(HttpClient http, IOptions<GeminiOptions> options, ILogger<GeminiListeningQuizWriter> logger,
        IAiUsageTracker? usageTracker = null)
    {
        _http = http;
        _options = options.Value;
        _logger = logger;
        _usage = usageTracker ?? NullAiUsageTracker.Instance;
    }

    public Task<IReadOnlyList<GeneratedListeningQuestion>> GenerateAsync(
        string videoTitle,
        IReadOnlyList<TranscriptSentenceDto> sentences,
        int questionCount,
        string cefrLevel,
        ListeningDifficultyMix mix,
        ListeningKindMix kinds,
        IReadOnlyList<string> avoidQuestions,
        CancellationToken cancellationToken = default) =>
        _usage.TrackAsync(AiFeature.ListeningQuiz, cancellationToken,
            () => GenerateCoreAsync(videoTitle, sentences, questionCount, cefrLevel, mix, kinds, avoidQuestions, cancellationToken));

    private async Task<IReadOnlyList<GeneratedListeningQuestion>> GenerateCoreAsync(
        string videoTitle,
        IReadOnlyList<TranscriptSentenceDto> sentences,
        int questionCount,
        string cefrLevel,
        ListeningDifficultyMix mix,
        ListeningKindMix kinds,
        IReadOnlyList<string> avoidQuestions,
        CancellationToken cancellationToken)
    {
        var transcript = string.Join("\n", sentences.Select(s =>
            $"[{s.Id} {(int)s.StartSeconds / 60}:{(int)s.StartSeconds % 60:00}] {s.Text}"));
        var prompt = $"""
            {ListeningQuizPrompts.GeneratePrompt}

            Student level: {cefrLevel}
            {ListeningQuizPrompts.LevelGuidance(cefrLevel)}

            Video title: {videoTitle}
            Write exactly {questionCount} questions.
            {ListeningQuizPrompts.DifficultySection(mix)}
            {ListeningQuizPrompts.KindSection(kinds)}
            {ListeningQuizPrompts.AvoidSection(avoidQuestions)}
            Transcript:
            {transcript}
            """;
        var reply = await SendAsync<GeneratedQuestions>(prompt, 0.4, GenerateSchema, "write", cancellationToken);
        return reply.Questions ?? [];
    }

    public Task<IReadOnlyList<ListeningQuestionReview>> ReviewAsync(
        string videoTitle,
        IReadOnlyList<TranscriptSentenceDto> sentences,
        IReadOnlyList<ListeningQuizQuestionDto> questions,
        string cefrLevel,
        CancellationToken cancellationToken = default) =>
        _usage.TrackAsync(AiFeature.ListeningQuiz, cancellationToken,
            () => ReviewCoreAsync(videoTitle, sentences, questions, cefrLevel, cancellationToken));

    private async Task<IReadOnlyList<ListeningQuestionReview>> ReviewCoreAsync(
        string videoTitle,
        IReadOnlyList<TranscriptSentenceDto> sentences,
        IReadOnlyList<ListeningQuizQuestionDto> questions,
        string cefrLevel,
        CancellationToken cancellationToken)
    {
        var transcript = string.Join("\n", sentences.Select(s => $"[{s.Id}] {s.Text}"));
        var items = questions.Select(q => new
        {
            questionId = q.Id,
            kind = q.Kind,
            question = q.Question,
            gapText = q.GapText,
            options = q.Options,
            markedAnswer = MarkedAnswer(q),
            evidence = q.EvidenceText
        });
        var prompt = $"""
            {ListeningQuizPrompts.ReviewPrompt}

            Student level: {cefrLevel}
            {ListeningQuizPrompts.LevelGuidance(cefrLevel)}

            Video title: {videoTitle}

            Transcript:
            {transcript}

            Questions:
            {JsonSerializer.Serialize(items, Json)}
            """;
        var reply = await SendAsync<QuestionReviews>(prompt, 0.0, ReviewSchema, "review", cancellationToken);
        return reply.Reviews ?? [];
    }

    /// <summary>What the reviewer checks as the answer: the right option, the missing words, the sentence, or the order.</summary>
    private static string MarkedAnswer(ListeningQuizQuestionDto q) => q.Kind switch
    {
        ListeningQuizRules.GapFill => string.Join(", ", q.Answers ?? []),
        ListeningQuizRules.Dictation => q.Answers is { Count: > 0 } answers ? answers[0] : string.Empty,
        ListeningQuizRules.Order => string.Join(" -> ", (q.CorrectOrder ?? []).Select(i => q.Options[i])),
        _ => q.CorrectIndex >= 0 && q.CorrectIndex < q.Options.Count ? q.Options[q.CorrectIndex] : string.Empty
    };

    // A reply that breaks the schema is asked for once more before the student sees an error.
    private async Task<T> SendAsync<T>(string prompt, double temperature, object schema, string step, CancellationToken cancellationToken)
        where T : class
    {
        try
        {
            return await SendOnceAsync<T>(prompt, temperature, schema, step, cancellationToken);
        }
        catch (ServiceUnavailableException error) when (error.Code == "CATALOG_AI_INVALID_OUTPUT")
        {
            return await SendOnceAsync<T>(prompt, temperature, schema, step, cancellationToken);
        }
    }

    private async Task<T> SendOnceAsync<T>(string prompt, double temperature, object schema, string step, CancellationToken cancellationToken)
        where T : class
    {
        if (string.IsNullOrWhiteSpace(_options.ApiKey)) throw Unavailable("AI_NOT_CONFIGURED");
        string text;
        try
        {
            using var request = new HttpRequestMessage(HttpMethod.Post,
                $"https://generativelanguage.googleapis.com/v1beta/models/{Uri.EscapeDataString(_options.Model)}:generateContent");
            request.Headers.Add("x-goog-api-key", _options.ApiKey);
            request.Content = JsonContent.Create(new
            {
                contents = new[] { new { role = "user", parts = new[] { new { text = prompt } } } },
                generationConfig = new { temperature, responseMimeType = "application/json", responseSchema = schema }
            });
            using var response = await _http.SendAsync(request, cancellationToken);
            if (response.StatusCode == HttpStatusCode.TooManyRequests)
                throw new AiQuotaExceededException(
                    "The AI is busy right now. Please try again in a minute.", AiQuotaExceededException.RateLimitCode);
            if (!response.IsSuccessStatusCode)
            {
                _logger.LogWarning("Gemini could not {Step} a listening quiz: HTTP {Status}.", step, (int)response.StatusCode);
                throw Unavailable("AI_UNAVAILABLE");
            }
            using var document = await JsonDocument.ParseAsync(await response.Content.ReadAsStreamAsync(cancellationToken), cancellationToken: cancellationToken);
            var candidate = document.RootElement.GetProperty("candidates")[0];
            if (candidate.TryGetProperty("finishReason", out var reason) && reason.GetString() is { } finish && finish != "STOP")
            {
                _logger.LogWarning("Gemini stopped a listening quiz {Step} early: {Reason}.", step, finish);
                throw Unavailable("CATALOG_AI_INVALID_OUTPUT");
            }
            text = string.Concat(candidate.GetProperty("content").GetProperty("parts").EnumerateArray()
                .Where(p => p.TryGetProperty("text", out _)).Select(p => p.GetProperty("text").GetString()));
        }
        catch (OperationCanceledException) when (!cancellationToken.IsCancellationRequested)
        {
            _logger.LogWarning("Gemini timed out while asked to {Step} a listening quiz.", step);
            throw Unavailable("AI_TIMEOUT");
        }
        catch (Exception ex) when (ex is HttpRequestException or KeyNotFoundException or InvalidOperationException
            or IndexOutOfRangeException or JsonException)
        {
            _logger.LogWarning(ex, "Gemini returned an unreadable answer to a listening quiz {Step} request.", step);
            throw Unavailable("CATALOG_AI_INVALID_OUTPUT");
        }

        try
        {
            return JsonSerializer.Deserialize<T>(text, Json) ?? throw new JsonException("Empty answer.");
        }
        catch (JsonException ex)
        {
            _logger.LogWarning(ex, "Gemini answered a listening quiz {Step} request with JSON that cannot be read.", step);
            throw Unavailable("CATALOG_AI_INVALID_OUTPUT");
        }
    }

    private static readonly object GenerateSchema = new
    {
        type = "OBJECT",
        properties = new
        {
            questions = new
            {
                type = "ARRAY",
                items = new
                {
                    type = "OBJECT",
                    properties = new
                    {
                        kind = new
                        {
                            type = "STRING",
                            @enum = new[]
                            {
                                ListeningQuizRules.MultipleChoice, ListeningQuizRules.WordChoice, ListeningQuizRules.GapFill,
                                ListeningQuizRules.Dictation, ListeningQuizRules.Order
                            }
                        },
                        question = new { type = "STRING" },
                        options = new { type = "ARRAY", items = new { type = "STRING" } },
                        correctIndex = new { type = "INTEGER" },
                        evidenceSentenceIds = new { type = "ARRAY", items = new { type = "STRING" } },
                        answerWords = new { type = "ARRAY", items = new { type = "STRING" } },
                        optionSentenceIds = new { type = "ARRAY", items = new { type = "STRING" } },
                        explanation = new { type = "STRING" }
                    },
                    required = new[] { "kind", "question", "options", "correctIndex", "evidenceSentenceIds", "explanation" },
                    propertyOrdering = new[]
                    {
                        "kind", "question", "options", "correctIndex", "evidenceSentenceIds", "answerWords",
                        "optionSentenceIds", "explanation"
                    }
                }
            }
        },
        required = new[] { "questions" }
    };

    private static readonly object ReviewSchema = new
    {
        type = "OBJECT",
        properties = new
        {
            reviews = new
            {
                type = "ARRAY",
                items = new
                {
                    type = "OBJECT",
                    properties = new
                    {
                        questionId = new { type = "STRING" },
                        keep = new { type = "BOOLEAN" },
                        reason = new { type = "STRING" }
                    },
                    required = new[] { "questionId", "keep", "reason" },
                    propertyOrdering = new[] { "questionId", "keep", "reason" }
                }
            }
        },
        required = new[] { "reviews" }
    };

    private static ServiceUnavailableException Unavailable(string code) =>
        new("We could not write questions for this video right now. Please try again in a moment.", code);

    private sealed record GeneratedQuestions(List<GeneratedListeningQuestion>? Questions);

    private sealed record QuestionReviews(List<ListeningQuestionReview>? Reviews);
}
