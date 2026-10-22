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

public sealed class GeminiPersonalizationService : IAiPersonalizationService
{
    private readonly HttpClient _httpClient;
    private readonly GeminiOptions _options;
    private readonly ILogger<GeminiPersonalizationService> _logger;

    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNameCaseInsensitive = true
    };

    public GeminiPersonalizationService(
        HttpClient httpClient,
        IOptions<GeminiOptions> options,
        ILogger<GeminiPersonalizationService> logger)
    {
        _httpClient = httpClient;
        _options = options.Value;
        _logger = logger;
    }

    public async Task<GeminiRoleplayEvaluationResult> EvaluateAndReplyTurnAsync(
        AiRoleplayPromptContext context,
        string? studentText,
        byte[]? audioBytes,
        string? audioMimeType,
        CancellationToken cancellationToken = default)
    {
        var systemPrompt = $"""
            You are an encouraging English speaking companion at Hope School (HELIX platform).
            Roleplay character: {context.AiRole} in scenario "{context.ScenarioTitle}".
            Student CEFR Level: {context.CefrLevel}.
            Student Learning Goals: {string.Join(", ", context.LearningGoals)}.
            Priority Weak Skill: {context.WeakSkillName}.
            Tracked Weaknesses to watch for: {string.Join("; ", context.ActiveWeaknesses)}.

            INSTRUCTIONS:
            1. If audio is provided, transcribe what the student said accurately into 'studentTranscript'.
            2. Evaluate the student's response gently:
               - Provide 'grammarNote' and 'pronunciationNote' in clear, friendly English.
               - Provide a natural 'correctedSentence' in English at {context.CefrLevel} level.
            3. Reply naturally in character ('aiReplyText') in English using {context.CefrLevel} vocabulary (1-2 short sentences, ending with an easy follow-up question).
            4. Provide 2 'suggestedReplies' in English that the student can use for their next turn.
            """;

        var userParts = new List<object>();

        if (audioBytes is { Length: > 0 })
        {
            var cleanMimeType = CleanAudioMimeType(audioMimeType);
            userParts.Add(new
            {
                inline_data = new
                {
                    mime_type = cleanMimeType,
                    data = Convert.ToBase64String(audioBytes)
                }
            });
            userParts.Add(new { text = "Listen to the student's audio response above and evaluate it." });
        }
        else
        {
            userParts.Add(new { text = $"Student response: \"{studentText}\"" });
        }

        var historyText = string.Join("\n", context.RecentTurns.Select(t => $"{t.Role}: {t.Content}"));
        if (!string.IsNullOrWhiteSpace(historyText))
        {
            userParts.Insert(0, new { text = $"Recent conversation history:\n{historyText}\n---" });
        }

        var responseSchema = new
        {
            type = "OBJECT",
            properties = new
            {
                studentTranscript = new { type = "STRING" },
                feedback = new
                {
                    type = "OBJECT",
                    properties = new
                    {
                        score = new { type = "INTEGER" },
                        grammarNote = new { type = "STRING" },
                        pronunciationNote = new { type = "STRING" },
                        correctedSentence = new { type = "STRING" }
                    },
                    required = new[] { "score", "grammarNote", "pronunciationNote", "correctedSentence" }
                },
                aiReplyText = new { type = "STRING" },
                suggestedReplies = new { type = "ARRAY", items = new { type = "STRING" } },
                detectedWeaknessToTrack = new { type = "STRING", nullable = true }
            },
            required = new[] { "studentTranscript", "feedback", "aiReplyText", "suggestedReplies" }
        };

        return await SendGeminiStructuredRequestAsync<GeminiRoleplayEvaluationResult>(
            _options.AnalysisModel,
            systemPrompt,
            userParts,
            responseSchema,
            cancellationToken);
    }

    public async Task<IReadOnlyList<AiWorkoutQuestionDto>> GenerateSkillWorkoutAsync(
        StudentAiContextSummaryDto context,
        string targetSkillName,
        CancellationToken cancellationToken = default)
    {
        var systemPrompt = $"""
            You are an English assessment designer for Hope School (HELIX platform).
            Create 5 single-choice practice questions tailored to this student:
            - CEFR Level: {context.EffectiveCefrLevel} ({context.EffectiveCourseLevel})
            - Target Weak Skill: {targetSkillName}
            - Student Interests/Goals: {string.Join(", ", context.LearningGoals)}
            - Recurring Mistakes to target: {string.Join("; ", context.ActiveWeaknesses)}

            Rules:
            - Each question must have 4 options with IDs "A", "B", "C", "D" and 1 correct answer in 'acceptedAnswers'.
            - 'explanation' must be written in clear, encouraging English explaining why the answer is correct.
            """;

        var userParts = new List<object>
        {
            new { text = "Generate 5 personalized multiple-choice workout questions now." }
        };

        var responseSchema = new
        {
            type = "ARRAY",
            items = new
            {
                type = "OBJECT",
                properties = new
                {
                    id = new { type = "STRING" },
                    skillAreaName = new { type = "STRING" },
                    type = new { type = "STRING" },
                    prompt = new { type = "STRING" },
                    options = new
                    {
                        type = "ARRAY",
                        items = new
                        {
                            type = "OBJECT",
                            properties = new
                            {
                                id = new { type = "STRING" },
                                content = new { type = "STRING" }
                            },
                            required = new[] { "id", "content" }
                        }
                    },
                    acceptedAnswers = new { type = "ARRAY", items = new { type = "STRING" } },
                    explanation = new { type = "STRING" }
                },
                required = new[] { "id", "skillAreaName", "type", "prompt", "options", "acceptedAnswers", "explanation" }
            }
        };

        return await SendGeminiStructuredRequestAsync<List<AiWorkoutQuestionDto>>(
            _options.FastModel,
            systemPrompt,
            userParts,
            responseSchema,
            cancellationToken);
    }

    private static string CleanAudioMimeType(string? mimeType)
    {
        if (string.IsNullOrWhiteSpace(mimeType)) return "audio/webm";
        var semi = mimeType.IndexOf(';');
        var baseType = semi > 0 ? mimeType[..semi].Trim() : mimeType.Trim();
        return string.IsNullOrWhiteSpace(baseType) ? "audio/webm" : baseType.ToLowerInvariant();
    }

    private async Task<TResult> SendGeminiStructuredRequestAsync<TResult>(
        string model,
        string systemInstruction,
        List<object> userParts,
        object responseSchema,
        CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(_options.ApiKey))
        {
            throw new ConflictException("Dịch vụ AI chưa được cấu hình API Key. Vui lòng liên hệ quản trị viên.");
        }

        try
        {
            return await ExecuteWithRetryAsync(
                () => SendGeminiAttemptAsync<TResult>(model, systemInstruction, userParts, responseSchema, cancellationToken),
                model,
                cancellationToken);
        }
        catch (GeminiTransientException ex) when (!string.IsNullOrWhiteSpace(_options.FallbackModel) &&
                                                   !string.Equals(model, _options.FallbackModel, StringComparison.OrdinalIgnoreCase))
        {
            _logger.LogWarning(
                "Gemini primary model {Model} temporarily busy ({StatusCode}). Seamlessly switching to fallback model {FallbackModel}...",
                model,
                ex.StatusCode,
                _options.FallbackModel);

            try
            {
                return await ExecuteWithRetryAsync(
                    () => SendGeminiAttemptAsync<TResult>(_options.FallbackModel, systemInstruction, userParts, responseSchema, cancellationToken),
                    _options.FallbackModel,
                    cancellationToken);
            }
            catch (GeminiTransientException fallbackEx)
            {
                _logger.LogError(
                    fallbackEx,
                    "Gemini fallback model {FallbackModel} also failed after primary model {Model} failed.",
                    _options.FallbackModel,
                    model);

                HandleGeminiFailure(fallbackEx);
                throw;
            }
        }
        catch (GeminiTransientException ex)
        {
            HandleGeminiFailure(ex);
            throw;
        }
    }

    private async Task<TResult> ExecuteWithRetryAsync<TResult>(
        Func<Task<TResult>> action,
        string model,
        CancellationToken cancellationToken,
        int maxRetries = 2)
    {
        for (var attempt = 1; attempt <= maxRetries; attempt++)
        {
            try
            {
                return await action();
            }
            catch (GeminiTransientException ex) when (attempt < maxRetries &&
                                                      (ex.StatusCode == HttpStatusCode.ServiceUnavailable ||
                                                       ex.StatusCode == HttpStatusCode.TooManyRequests))
            {
                _logger.LogWarning(
                    "Gemini model {Model} returned temporary {StatusCode} (Spike in demand). Retrying in {Delay}ms (attempt {Attempt}/{MaxRetries})...",
                    model,
                    ex.StatusCode,
                    attempt * 1000,
                    attempt,
                    maxRetries);

                await Task.Delay(attempt * 1000, cancellationToken);
            }
        }

        throw new InvalidOperationException("Unreachable retry state.");
    }

    private static void HandleGeminiFailure(GeminiTransientException ex)
    {
        if (ex.StatusCode is HttpStatusCode.TooManyRequests or HttpStatusCode.ServiceUnavailable)
        {
            throw new ConflictException("Hệ thống AI đang quá tải lượt truy cập (High Demand). Vui lòng thử lại sau giây lát.");
        }

        if (ex.StatusCode == HttpStatusCode.RequestTimeout)
        {
            throw new ConflictException("Dịch vụ AI phản hồi quá thời gian chờ (Timeout). Vui lòng gửi lại tin nhắn.");
        }

        throw new ConflictException("Dịch vụ AI hiện không khả dụng. Vui lòng thử lại sau.");
    }

    private async Task<TResult> SendGeminiAttemptAsync<TResult>(
        string model,
        string systemInstruction,
        List<object> userParts,
        object responseSchema,
        CancellationToken cancellationToken)
    {
        var endpoint = $"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={_options.ApiKey}";

        object generationConfig;
        if (model.Contains("2.5", StringComparison.OrdinalIgnoreCase))
        {
            generationConfig = new
            {
                temperature = 0.3,
                responseMimeType = "application/json",
                responseSchema,
                thinkingConfig = new { thinkingBudget = _options.ThinkingBudget }
            };
        }
        else if (model.Contains("3.8", StringComparison.OrdinalIgnoreCase))
        {
            generationConfig = new
            {
                temperature = 0.3,
                responseMimeType = "application/json",
                responseSchema,
                thinkingConfig = new { thinkingLevel = "low" }
            };
        }
        else if (model.Contains("3", StringComparison.OrdinalIgnoreCase))
        {
            generationConfig = new
            {
                temperature = 0.3,
                responseMimeType = "application/json",
                responseSchema,
                thinkingConfig = new
                {
                    thinkingLevel = string.IsNullOrWhiteSpace(_options.ThinkingLevel) ? "minimal" : _options.ThinkingLevel
                }
            };
        }
        else
        {
            generationConfig = new
            {
                temperature = 0.3,
                responseMimeType = "application/json",
                responseSchema
            };
        }

        var payload = new
        {
            system_instruction = new { parts = new[] { new { text = systemInstruction } } },
            contents = new[] { new { role = "user", parts = userParts } },
            generationConfig
        };

        HttpResponseMessage response;
        try
        {
            response = await _httpClient.PostAsJsonAsync(endpoint, payload, cancellationToken);
        }
        catch (OperationCanceledException ex) when (!cancellationToken.IsCancellationRequested)
        {
            _logger.LogWarning(ex, "Gemini request timed out for model {Model}.", model);
            throw new GeminiTransientException(
                HttpStatusCode.RequestTimeout,
                $"Request to Gemini model {model} timed out after {_options.TimeoutSeconds} seconds.",
                ex);
        }

        using (response)
        {
            if (!response.IsSuccessStatusCode)
            {
                var errorBody = await response.Content.ReadAsStringAsync(cancellationToken);
                _logger.LogWarning(
                    "Gemini API returned error {StatusCode} for model {Model}. Response: {ResponseBody}",
                    response.StatusCode,
                    model,
                    errorBody);

                if (response.StatusCode is HttpStatusCode.TooManyRequests
                    or HttpStatusCode.ServiceUnavailable
                    or HttpStatusCode.GatewayTimeout
                    or HttpStatusCode.NotFound)
                {
                    throw new GeminiTransientException(
                        response.StatusCode,
                        $"Gemini error ({response.StatusCode}): {errorBody}");
                }

                if (response.StatusCode == HttpStatusCode.BadRequest &&
                    (errorBody.Contains("not available", StringComparison.OrdinalIgnoreCase) ||
                     errorBody.Contains("not supported", StringComparison.OrdinalIgnoreCase) ||
                     errorBody.Contains("deprecated", StringComparison.OrdinalIgnoreCase) ||
                     errorBody.Contains("legacy", StringComparison.OrdinalIgnoreCase)))
                {
                    throw new GeminiTransientException(
                        response.StatusCode,
                        $"Gemini model {model} not supported: {errorBody}");
                }

                throw new ConflictException($"Không thể kết nối với dịch vụ AI ({response.StatusCode}). Vui lòng thử lại sau.");
            }

            using var doc = await JsonDocument.ParseAsync(
                await response.Content.ReadAsStreamAsync(cancellationToken),
                cancellationToken: cancellationToken);

            var root = doc.RootElement;
            if (!root.TryGetProperty("candidates", out var candidates) || candidates.GetArrayLength() == 0)
            {
                _logger.LogError("Gemini response missing 'candidates' for model {Model}.", model);
                throw new ConflictException("Dịch vụ AI không trả về kết quả hợp lệ. Vui lòng thử lại.");
            }

            var candidate = candidates[0];
            if (!candidate.TryGetProperty("content", out var content) ||
                !content.TryGetProperty("parts", out var parts) ||
                parts.GetArrayLength() == 0 ||
                !parts[0].TryGetProperty("text", out var textProp))
            {
                _logger.LogError("Gemini candidate missing text parts for model {Model}.", model);
                throw new ConflictException("Dịch vụ AI không trả về nội dung hợp lệ. Vui lòng thử lại.");
            }

            var rawJson = textProp.GetString();
            if (string.IsNullOrWhiteSpace(rawJson))
            {
                throw new ConflictException("Dịch vụ AI trả về phản hồi rỗng. Vui lòng thử lại.");
            }

            return JsonSerializer.Deserialize<TResult>(rawJson, JsonOptions)
                ?? throw new ConflictException("Không thể phân tích dữ liệu phản hồi từ AI.");
        }
    }

    private sealed class GeminiTransientException : Exception
    {
        public HttpStatusCode StatusCode { get; }

        public GeminiTransientException(HttpStatusCode statusCode, string message, Exception? inner = null)
            : base(message, inner)
        {
            StatusCode = statusCode;
        }
    }
}
