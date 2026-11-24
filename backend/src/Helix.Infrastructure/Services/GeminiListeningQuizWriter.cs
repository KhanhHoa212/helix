using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiPractice.DTOs;
using Helix.Infrastructure.Options;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace Helix.Infrastructure.Services;

/// <summary>
/// Writes and reviews listening comprehension questions with Gemini. Same instructions, level guidance and output shape
/// as the DeepSeek writer, so the caller's checks against the transcript do not depend on the provider.
/// </summary>
public sealed class GeminiListeningQuizWriter : IListeningQuizWriter
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    private readonly HttpClient _http;
    private readonly GeminiOptions _options;
    private readonly ILogger<GeminiListeningQuizWriter> _logger;

    public GeminiListeningQuizWriter(HttpClient http, IOptions<GeminiOptions> options, ILogger<GeminiListeningQuizWriter> logger)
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
        var prompt = $"""
            {DeepSeekListeningQuizWriter.GeneratePrompt}

            Student level: {cefrLevel}
            {DeepSeekListeningQuizWriter.LevelGuidance(cefrLevel)}

            Video title: {videoTitle}
            Write exactly {questionCount} questions.
            {DeepSeekListeningQuizWriter.AvoidSection(avoidQuestions)}
            Transcript:
            {transcript}
            """;
        var reply = await SendAsync<GeneratedQuestions>(prompt, 0.4, "write", cancellationToken);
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
            {DeepSeekListeningQuizWriter.ReviewPrompt}

            Student level: {cefrLevel}
            {DeepSeekListeningQuizWriter.LevelGuidance(cefrLevel)}

            Video title: {videoTitle}

            Transcript:
            {transcript}

            Questions:
            {JsonSerializer.Serialize(items, Json)}
            """;
        var reply = await SendAsync<QuestionReviews>(prompt, 0.0, "review", cancellationToken);
        return reply.Reviews ?? [];
    }

    private async Task<T> SendAsync<T>(string prompt, double temperature, string step, CancellationToken cancellationToken)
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
                generationConfig = new { temperature, responseMimeType = "application/json" }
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

    private static ServiceUnavailableException Unavailable(string code) =>
        new("We could not write questions for this video right now. Please try again in a moment.", code);

    private sealed record GeneratedQuestions(List<GeneratedListeningQuestion>? Questions);

    private sealed record QuestionReviews(List<ListeningQuestionReview>? Reviews);
}
