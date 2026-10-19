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
               - Provide 'grammarNote' and 'pronunciationNote' in Vietnamese so the student understands clearly.
               - Provide a natural 'correctedSentence' in English at {context.CefrLevel} level.
            3. Reply naturally in character ('aiReplyText') in English using {context.CefrLevel} vocabulary (1-2 short sentences, ending with an easy follow-up question).
            4. Provide 2 'suggestedReplies' in English that the student can use for their next turn.
            """;

        var userParts = new List<object>();

        if (audioBytes is { Length: > 0 })
        {
            userParts.Add(new
            {
                inline_data = new
                {
                    mime_type = string.IsNullOrWhiteSpace(audioMimeType) ? "audio/webm" : audioMimeType,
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
            - 'explanation' must be written in clear, encouraging Vietnamese explaining why the answer is correct.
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

    private async Task<TResult> SendGeminiStructuredRequestAsync<TResult>(
        string model,
        string systemInstruction,
        List<object> userParts,
        object responseSchema,
        CancellationToken cancellationToken)
    {
        var endpoint = $"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={_options.ApiKey}";

        var payload = new
        {
            system_instruction = new { parts = new[] { new { text = systemInstruction } } },
            contents = new[] { new { role = "user", parts = userParts } },
            generationConfig = new
            {
                temperature = 0.3,
                responseMimeType = "application/json",
                responseSchema
            }
        };

        using var response = await _httpClient.PostAsJsonAsync(endpoint, payload, cancellationToken);

        if (response.StatusCode == HttpStatusCode.TooManyRequests)
        {
            _logger.LogWarning("Gemini free tier rate limit reached for model {Model}.", model);
            throw new ConflictException("AI Coach is receiving many requests right now. Please wait a few seconds and try again.");
        }

        response.EnsureSuccessStatusCode();

        using var doc = await JsonDocument.ParseAsync(
            await response.Content.ReadAsStreamAsync(cancellationToken),
            cancellationToken: cancellationToken);

        var rawJson = doc.RootElement
            .GetProperty("candidates")[0]
            .GetProperty("content")
            .GetProperty("parts")[0]
            .GetProperty("text")
            .GetString();

        return JsonSerializer.Deserialize<TResult>(rawJson!, JsonOptions)!;
    }
}