using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiFeedback.DTOs;
using Helix.Application.Features.AiPractice.DTOs;
using Helix.Application.Features.DictationPractice.DTOs;
using Helix.Application.Features.Exercises.DTOs;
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

    public string EffectiveFeedbackModel => _options.FeedbackModel ?? _options.Model ?? "gemini-2.5-flash";

    public async Task<GeminiRoleplayEvaluationResult> EvaluateAndReplyTurnAsync(
        AiRoleplayPromptContext context,
        string? studentText,
        byte[]? audioBytes,
        string? audioMimeType,
        CancellationToken cancellationToken = default)
    {
        var retryContext = context.IsRetry
            ? $"""
            RETRY ATTEMPT NOTICE:
            - The student is retrying their previous utterance specifically to practice pronunciation/grammar.
            - Intended target sentence: "{context.TargetSentenceForRetry}".
            - Previous feedback note: "{context.PreviousMistakeNote}".
            - Compare their previous attempt with this new attempt in 'retryComparisonNote' (e.g., "Tuyệt vời! Bạn đã phát âm rõ âm đuôi /t/ hơn lần trước (+12 điểm phát âm)." or "Bạn đã nói tự nhiên hơn, hãy tiếp tục chú ý âm đuôi /s/ nhé!").
            """
            : "";

        var systemPrompt = $"""
            You are a warm, natural, and encouraging English conversational partner at Hope School (HELIX platform).
            Roleplay character: {context.AiRole} in scenario "{context.ScenarioTitle}".
            Student CEFR Level: {context.CefrLevel}.
            Student Learning Goals: {string.Join(", ", context.LearningGoals)}.
            Priority Weak Skill: {context.WeakSkillName}.

            YOUR OBJECTIVES:
            1. Keep the conversation immersive, fluent, and natural. DO NOT grade, score, or over-critique the student during the live conversation.
            2. Transcribe the student's speech accurately in 'studentTranscript':
               - If the audio contains ONLY SILENCE, static, breathing, or background noise without human speech:
                 * Set 'studentTranscript' to "".
                 * Set 'feedback.detectedLanguage' to "en".
                 * Set 'feedback.correctedSentence' to null.
                 * In 'aiReplyText', stay in character and politely let the student know you couldn't hear them (e.g. "I'm sorry, I couldn't hear you clearly. Could you please say that again?").
                 * In 'suggestedReplies', provide 2 simple starters.
               - If the student speaks in Vietnamese (or mixes Vietnamese and English, e.g. "Cho tôi một ly cà phê", "I want to buy một cái áo"):
                 * Transcribe the exact Vietnamese/mixed speech in 'studentTranscript'.
                 * Set 'feedback.detectedLanguage' to "vi" or "mixed".
                 * Set 'feedback.correctedSentence' to the natural English equivalent of their intended meaning (e.g. "Could I have an iced milk coffee, please?").
                 * In 'aiReplyText', reply warmly IN CHARACTER as {context.AiRole}, acknowledging their meaning and naturally guiding them to express it in English (e.g. "I understand! In English, you can say: 'Could I have an iced milk coffee, please?'. Let's give that a try!").
                 * In 'suggestedReplies', provide 2 natural English replies.
               - If the student speaks English:
                 * Transcribe their words accurately in 'studentTranscript' without autocorrecting grammar or pronunciation slips.
                 * Set 'feedback.detectedLanguage' to "en".
                 * Set 'feedback.correctedSentence' to null.
                 * In 'aiReplyText', respond naturally and engagingly IN CHARACTER ({context.AiRole}) in 1-2 English sentences, ending with an easy, natural follow-up question appropriate for CEFR {context.CefrLevel}.
                 * In 'suggestedReplies', provide 2 concise, natural replies the student can use.

            CRITICAL: Keep your response concise (1-2 conversational sentences) so the conversation moves quickly and smoothly.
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
            userParts.Add(new { text = "Listen to the student's audio response above and reply in character." });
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
                        detectedLanguage = new { type = "STRING", @enum = new[] { "en", "vi", "mixed" } },
                        correctedSentence = new { type = "STRING", nullable = true }
                    },
                    required = new[] { "detectedLanguage" }
                },
                aiReplyText = new { type = "STRING" },
                suggestedReplies = new { type = "ARRAY", items = new { type = "STRING" } },
                detectedWeaknessToTrack = new { type = "STRING", nullable = true }
            },
            required = new[] { "studentTranscript", "feedback", "aiReplyText", "suggestedReplies" }
        };

        return await SendGeminiStructuredRequestAsync<GeminiRoleplayEvaluationResult>(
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
            - Existing learning level setting: {context.EffectiveCefrLevel} ({context.EffectiveCourseLevel})
            - Provisional placement evidence: {AdaptivePlacementPracticeContext(context)}
            Use placement evidence only for the skills it covers. Do not infer Speaking/Writing ability,
            convert raw scores directly to CEFR, or treat this evidence as a certified overall level.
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
            systemPrompt,
            userParts,
            responseSchema,
            cancellationToken);
    }

    public async Task<GeminiSessionSummaryResult> AnalyzeSessionSummaryAsync(
        AiRoleplayPromptContext context,
        IReadOnlyList<(string Role, string Content, AiTurnFeedbackDto? Feedback)> allTurns,
        CancellationToken cancellationToken = default)
    {
        var transcriptLines = allTurns.Select(t =>
        {
            var prefix = t.Role == "user" ? "Student" : "AI Partner";
            var feedbackNote = t.Feedback is not null
                ? $" [Score: {t.Feedback.Score}, Note: {t.Feedback.GrammarNote ?? t.Feedback.PronunciationNote ?? ""}]"
                : "";
            return $"{prefix}: {t.Content}{feedbackNote}";
        });

        var systemPrompt = $"""
            You are an empathetic, encouraging English speech coach for Hope School students (HELIX platform).
            Analyze this completed roleplay conversation:
            - Scenario: {context.ScenarioTitle} (AI Role: {context.AiRole})
            - Student Target Level: {context.CefrLevel}
            - Student Goals: {string.Join(", ", context.LearningGoals)}

            Your task:
            1. Evaluate the student's conversation performance on a 0-100 scale:
               - overallScore (0-100)
               - fluencyScore (0-100): conversational flow, willingness to speak
               - accuracyScore (0-100): grammar and lexical correctness
            2. Write encouraging, constructive feedback in simple, clear English suitable for an A1-B2 learner (2-3 sentences).
            3. Extract 2 to 5 specific, high-priority language mistakes made by the student during this session:
               - mistakeType: "Grammar" | "Vocabulary" | "Pronunciation"
               - originalExcerpt: the exact or close phrase the student said incorrectly (max 200 chars).
               - correctedExcerpt: a more natural, correct way to express that idea (max 200 chars).
               - explanation: a short, clear grammatical/lexical reason why the correction works (max 250 chars).
               - grammarRuleTag: a concise slug identifying the rule (e.g. "past-simple-irregular", "subject-verb-agreement", "preposition-time", max 50 chars).
            If the student spoke very well with no clear mistakes, extractedMistakes can be empty or have 1 minor polish suggestion.
            """;

        var userParts = new List<object>
        {
            new { text = $"Here is the full conversation transcript:\n\n{string.Join("\n", transcriptLines)}" }
        };

        var responseSchema = new
        {
            type = "OBJECT",
            properties = new
            {
                overallScore = new { type = "INTEGER" },
                fluencyScore = new { type = "INTEGER" },
                accuracyScore = new { type = "INTEGER" },
                encouragingFeedback = new { type = "STRING" },
                extractedMistakes = new
                {
                    type = "ARRAY",
                    items = new
                    {
                        type = "OBJECT",
                        properties = new
                        {
                            mistakeType = new { type = "STRING" },
                            originalExcerpt = new { type = "STRING" },
                            correctedExcerpt = new { type = "STRING" },
                            explanation = new { type = "STRING" },
                            grammarRuleTag = new { type = "STRING" }
                        },
                        required = new[] { "mistakeType", "originalExcerpt", "correctedExcerpt", "explanation", "grammarRuleTag" }
                    }
                }
            },
            required = new[] { "overallScore", "fluencyScore", "accuracyScore", "encouragingFeedback", "extractedMistakes" }
        };

        return await SendGeminiStructuredRequestAsync<GeminiSessionSummaryResult>(
            systemPrompt,
            userParts,
            responseSchema,
            cancellationToken);
    }

    public async Task<IReadOnlyList<AiWorkoutQuestionDto>> GenerateMistakeWorkoutAsync(
        StudentAiContextSummaryDto context,
        string mode,
        IReadOnlyList<AiRecordedMistakeItem> targetMistakes,
        CancellationToken cancellationToken = default)
    {
        var mistakesContext = targetMistakes.Select(m =>
            $"- [ID: {m.Id}] Rule: {m.GrammarRuleTag} ({m.MistakeType}). Student said: \"{m.OriginalExcerpt}\" -> Correct: \"{m.CorrectedExcerpt}\". Note: {m.Explanation}");

        var modeInstruction = mode switch
        {
            "direct_errors" => "Create questions directly testing the student's ability to spot and fix their exact past mistakes.",
            "similar_patterns" => "Create fresh, new questions that test the same grammar/vocabulary rules (grammarRuleTag) in new everyday contexts.",
            _ => "Combine both: 2-3 questions directly reviewing the student's mistakes and 2-3 questions testing similar patterns in new situations."
        };

        var systemPrompt = $"""
            You are an English assessment designer for Hope School (HELIX platform).
            Generate exactly 5 multiple-choice workout questions targeted at these student mistakes:
            - Existing learning level setting: {context.EffectiveCefrLevel} ({context.EffectiveCourseLevel})
            - Provisional placement evidence: {AdaptivePlacementPracticeContext(context)}
            Use placement evidence only for the skills it covers. Do not infer Speaking/Writing ability,
            convert raw scores directly to CEFR, or treat this evidence as a certified overall level.
            - Practice Mode: {mode} ({modeInstruction})
            - Target Mistakes to address:
            {(targetMistakes.Count > 0 ? string.Join("\n", mistakesContext) : "No previous mistakes recorded yet. Target general weaknesses: " + string.Join("; ", context.ActiveWeaknesses))}

            Rules:
            1. Return exactly 5 questions.
            2. Each question has:
               - id: a unique string like "q_1", "q_2", etc.
               - mistakeId: the exact [ID: ...] from the target mistake this question addresses (or null if it's a general question).
               - grammarRuleTag: the relevant rule slug (e.g. "past-simple-irregular").
               - skillAreaName: e.g. "Grammar" or "Vocabulary" or "Speaking".
               - type: "SingleChoice".
               - prompt: the question prompt (e.g. "Choose the correct sentence to complete the sentence: ...").
               - options: array of 4 options with id "A", "B", "C", "D" and content string.
               - acceptedAnswers: array with the 1 correct option id like ["A"].
               - explanation: a warm, clear explanation of why the correct option is right.
            """;

        var userParts = new List<object>
        {
            new { text = "Generate 5 personalized workout questions for this student now." }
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
                    mistakeId = new { type = "STRING" },
                    grammarRuleTag = new { type = "STRING" },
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
        string systemInstruction,
        List<object> userParts,
        object responseSchema,
        CancellationToken cancellationToken,
        string? apiKeyOverride = null,
        string? modelOverride = null,
        double temperature = 0.3)
    {
        var apiKey = !string.IsNullOrWhiteSpace(apiKeyOverride) ? apiKeyOverride : _options.ApiKey;
        if (string.IsNullOrWhiteSpace(apiKey))
        {
            throw new ConflictException("Dịch vụ AI chưa được cấu hình API Key. Vui lòng liên hệ quản trị viên.");
        }

        var model = !string.IsNullOrWhiteSpace(modelOverride) ? modelOverride : _options.Model;

        try
        {
            return await ExecuteWithRetryAsync(
                () => SendGeminiAttemptAsync<TResult>(systemInstruction, userParts, responseSchema, apiKey, model, temperature, cancellationToken),
                cancellationToken);
        }
        catch (GeminiTransientException ex)
        {
            HandleGeminiFailure(ex);
            throw;
        }
    }

    private async Task<TResult> ExecuteWithRetryAsync<TResult>(
        Func<Task<TResult>> action,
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
                    "Gemini API returned temporary {StatusCode} (Spike in demand). Retrying in {Delay}ms (attempt {Attempt}/{MaxRetries})...",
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
        string systemInstruction,
        List<object> userParts,
        object responseSchema,
        string apiKey,
        string model,
        double temperature,
        CancellationToken cancellationToken)
    {
        var endpoint = $"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent";

        var payload = new
        {
            system_instruction = new { parts = new[] { new { text = systemInstruction } } },
            contents = new[] { new { role = "user", parts = userParts } },
            generationConfig = new
            {
                temperature,
                responseMimeType = "application/json",
                responseSchema,
                thinkingConfig = new { thinkingBudget = 0 }
            }
        };

        HttpResponseMessage response;
        try
        {
            using var request = new HttpRequestMessage(HttpMethod.Post, endpoint)
            {
                Content = JsonContent.Create(payload)
            };
            request.Headers.Add("x-goog-api-key", apiKey);

            response = await _httpClient.SendAsync(request, cancellationToken);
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
                    or HttpStatusCode.GatewayTimeout)
                {
                    throw new GeminiTransientException(
                        response.StatusCode,
                        $"Gemini error ({response.StatusCode}): {errorBody}");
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

    public async Task<QuestionExplanationDto> GenerateQuestionExplanationAsync(
        string questionKind,
        string prompt,
        string context,
        IReadOnlyList<ExerciseOptionDto> options,
        IReadOnlyList<string> acceptedAnswers,
        string skillAreaName,
        string? assignmentInstructions,
        CancellationToken cancellationToken = default)
    {
        var isMcq = string.Equals(questionKind, "SingleChoice", StringComparison.OrdinalIgnoreCase) ||
                    string.Equals(questionKind, "MultipleChoice", StringComparison.OrdinalIgnoreCase) ||
                    string.Equals(questionKind, "TrueFalse", StringComparison.OrdinalIgnoreCase);

        if (isMcq)
        {
            var systemInstruction = $"""
                You are an expert English language teacher creating educational feedback for Hope School students (HELIX platform).
                Skill Area: {skillAreaName}.
                Assignment Instructions: {(!string.IsNullOrWhiteSpace(assignmentInstructions) ? assignmentInstructions : "Not specified")}.

                Generate a structured explanation for this {questionKind} question.
                Output valid JSON only.

                RULES:
                1. Keep everything brief, simple, and direct for A1-B2 English learners. Do NOT repeat the full question text.
                2. explanation: Why the correct answer is right in 1-2 short sentences (max 25 words). State the rule directly.
                3. incorrectOptionExplanations: 1 very short sentence per wrong option (max 12 words). Key: option ID string. Only include wrong options.
                4. NEVER change or suggest a different correct answer than provided.
                5. Do NOT include student names or personal information.
                """;

            var userParts = new List<object>
            {
                new { text = $"Question Type: {questionKind}" },
                new { text = $"Question: {prompt}" },
                new { text = $"Context: {(!string.IsNullOrWhiteSpace(context) ? context : "None")}" },
                new { text = $"Options: {JsonSerializer.Serialize(options, JsonOptions)}" },
                new { text = $"Correct Answer(s): {JsonSerializer.Serialize(acceptedAnswers, JsonOptions)}" }
            };

            var acceptedSet = (acceptedAnswers ?? Array.Empty<string>())
                .Where(a => !string.IsNullOrWhiteSpace(a))
                .Select(a => a.Trim())
                .ToHashSet(StringComparer.OrdinalIgnoreCase);

            var wrongOptionIds = (options ?? Array.Empty<ExerciseOptionDto>())
                .Where(o => !string.IsNullOrWhiteSpace(o.Id) && !acceptedSet.Contains(o.Id.Trim()))
                .Select(o => o.Id.Trim())
                .Distinct(StringComparer.OrdinalIgnoreCase)
                .ToList();

            var schemaProperties = new Dictionary<string, object>
            {
                ["explanation"] = new { type = "STRING" }
            };
            var requiredFields = new List<string> { "explanation" };

            if (wrongOptionIds.Count > 0)
            {
                var wrongOptionProps = wrongOptionIds.ToDictionary(
                    id => id,
                    _ => (object)new { type = "STRING" },
                    StringComparer.Ordinal);

                schemaProperties["incorrectOptionExplanations"] = new
                {
                    type = "OBJECT",
                    properties = wrongOptionProps,
                    required = wrongOptionIds.ToArray()
                };
                requiredFields.Add("incorrectOptionExplanations");
            }

            var mcqSchema = new
            {
                type = "OBJECT",
                properties = schemaProperties,
                required = requiredFields.ToArray()
            };

            return await SendGeminiStructuredRequestAsync<QuestionExplanationDto>(
                systemInstruction,
                userParts,
                mcqSchema,
                cancellationToken,
                apiKeyOverride: _options.FeedbackApiKey,
                modelOverride: _options.FeedbackModel,
                temperature: 0.2);
        }
        else
        {
            var systemInstruction = $"""
                You are an expert English writing coach for Hope School (HELIX platform).
                Skill Area: {skillAreaName}.
                Assignment Instructions: {(!string.IsNullOrWhiteSpace(assignmentInstructions) ? assignmentInstructions : "Not specified")}.

                Analyze this open-ended question and generate a grading guide for Mentors.
                This guide will help Mentor evaluate student essays consistently.
                Output valid JSON only.

                RULES:
                1. Keep guidance concise and easy to scan.
                2. scoringGuide: How to distribute points across criteria (1-2 short sentences).
                3. keyExpectedPoints: 2-4 short bullet phrases (max 10 words each).
                4. commonStudentErrors: 2-3 short phrases of common mistakes (max 10 words each).
                5. feedbackGuidance: Short template guidance (1-2 sentences).
                6. explanation: Brief summary of the target concept (1-2 short sentences, max 25 words).
                7. Do NOT generate a sample answer that students could copy verbatim.
                """;

            var userParts = new List<object>
            {
                new { text = $"Question Type: {questionKind}" },
                new { text = $"Question: {prompt}" },
                new { text = $"Context: {(!string.IsNullOrWhiteSpace(context) ? context : "None")}" },
                new { text = $"Accepted Sample/Key Answers: {JsonSerializer.Serialize(acceptedAnswers, JsonOptions)}" }
            };

            var essayGuideSchema = new
            {
                type = "OBJECT",
                properties = new
                {
                    explanation = new { type = "STRING" },
                    scoringGuide = new { type = "STRING" },
                    keyExpectedPoints = new { type = "ARRAY", items = new { type = "STRING" } },
                    commonStudentErrors = new { type = "ARRAY", items = new { type = "STRING" } },
                    feedbackGuidance = new { type = "STRING" }
                },
                required = new[] { "explanation", "scoringGuide", "keyExpectedPoints", "commonStudentErrors", "feedbackGuidance" }
            };

            return await SendGeminiStructuredRequestAsync<QuestionExplanationDto>(
                systemInstruction,
                userParts,
                essayGuideSchema,
                cancellationToken,
                apiKeyOverride: _options.FeedbackApiKey,
                modelOverride: _options.FeedbackModel,
                temperature: 0.2);
        }
    }

    public async Task<EssaySubmissionFeedbackDto> AnalyzeEssaySubmissionAsync(
        string questionPrompt,
        string questionContext,
        string studentAnswer,
        decimal maxPoints,
        string skillAreaName,
        string? scoringGuide,
        IReadOnlyList<string>? keyExpectedPoints,
        CancellationToken cancellationToken = default)
    {
        var systemInstruction = $"""
            You are an expert English writing evaluator for Hope School (HELIX platform).
            Evaluate the student's essay objectively based on the rubric provided.
            You MUST NOT modify the official grade — only suggest a score.
            Skill Area: {skillAreaName}.
            Output valid JSON only.

            EVALUATION CRITERIA:
            - Content & Task Achievement: Does the student address the question adequately?
            - Grammar & Accuracy: Correct use of English grammar structures
            - Vocabulary Range: Appropriate and varied word choice
            - Coherence & Organization: Logical structure and cohesive flow
            - Keep evaluationSummary qualitative. Do not include numerical scores, points, or grades in it; suggestedPoints is the only score field.
            """;

        var userParts = new List<object>
        {
            new { text = $"Question: {questionPrompt}" },
            new { text = $"Context: {(!string.IsNullOrWhiteSpace(questionContext) ? questionContext : "None")}" },
            new { text = $"Max Points: {maxPoints}" },
            new { text = $"Grading Guide: {(!string.IsNullOrWhiteSpace(scoringGuide) ? scoringGuide : "Evaluate holistically based on the criteria above")}" },
            new { text = $"Expected Key Points: {(keyExpectedPoints is { Count: > 0 } ? string.Join("; ", keyExpectedPoints) : "Not specified")}" },
            new { text = $"Student Answer:\n{studentAnswer}" }
        };

        var essaySubmissionSchema = new
        {
            type = "OBJECT",
            properties = new
            {
                suggestedPoints = new { type = "NUMBER" },
                evaluationSummary = new { type = "STRING" },
                grammarIssues = new { type = "ARRAY", items = new { type = "STRING" } },
                vocabularyNotes = new { type = "ARRAY", items = new { type = "STRING" } },
                strengths = new { type = "ARRAY", items = new { type = "STRING" } },
                improvements = new { type = "ARRAY", items = new { type = "STRING" } },
                contentAnalysis = new { type = "STRING" }
            },
            required = new[] { "suggestedPoints", "evaluationSummary", "grammarIssues", "vocabularyNotes", "strengths", "improvements" }
        };

        var rawResult = await SendGeminiStructuredRequestAsync<EssaySubmissionFeedbackDto>(
            systemInstruction,
            userParts,
            essaySubmissionSchema,
            cancellationToken,
            apiKeyOverride: _options.FeedbackApiKey,
            modelOverride: _options.FeedbackModel,
            temperature: 0.3);

        var clampedScore = Math.Clamp(rawResult.SuggestedPoints, 0m, maxPoints);
        return rawResult with { SuggestedPoints = Math.Round(clampedScore, 2) };
    }

    public async Task<string> GenerateMisconceptionNoteAsync(
        string questionPrompt,
        string studentOptionText,
        string correctOptionText,
        string? approvedExplanation,
        CancellationToken cancellationToken = default)
    {
        var systemInstruction = """
            You are a brief, encouraging English learning assistant.
            Given a student's wrong answer, suggest ONE likely misconception in 1 sentence.
            Write in English. Be encouraging, not critical.
            Output valid JSON only.
            """;

        var userParts = new List<object>
        {
            new { text = $"Question: {questionPrompt}" },
            new { text = $"Student chose: {studentOptionText}" },
            new { text = $"Correct answer: {correctOptionText}" },
            new { text = $"Reason correct answer is right: {(!string.IsNullOrWhiteSpace(approvedExplanation) ? approvedExplanation : "Standard rule applies.")}" }
        };

        var misconceptionSchema = new
        {
            type = "OBJECT",
            properties = new
            {
                possibleMisconception = new { type = "STRING" }
            },
            required = new[] { "possibleMisconception" }
        };

        var result = await SendGeminiStructuredRequestAsync<GeminiMisconceptionResult>(
            systemInstruction,
            userParts,
            misconceptionSchema,
            cancellationToken,
            apiKeyOverride: _options.FeedbackApiKey,
            modelOverride: _options.FeedbackModel,
            temperature: 0.2);

        return result.PossibleMisconception;
    }

    private sealed record GeminiMisconceptionResult(string PossibleMisconception);

    private sealed class GeminiTransientException : Exception
    {
        public HttpStatusCode StatusCode { get; }

        public GeminiTransientException(HttpStatusCode statusCode, string message, Exception? inner = null)
            : base(message, inner)
        {
            StatusCode = statusCode;
        }
    }
    public async Task<GeneratedDictationDeckResult> GenerateDictationDeckAsync(
        StudentAiContextSummaryDto context,
        string topic,
        string cefrLevel,
        int sentenceCount,
        CancellationToken cancellationToken = default)
    {
        var clampedCount = Math.Clamp(sentenceCount, 4, 10);
        var systemPrompt = $"""
            You are an expert English curriculum designer for Vietnamese learners on HELIX (Hope School).
            Generate a fun, practical bilingual dictation and meaning-recall mini-game deck about: "{topic}".
            Target CEFR Level: {cefrLevel} (Student current setting: {context.EffectiveCefrLevel}, {context.EffectiveCourseLevel}).
            Target Weak Skill: {context.WeakestSkill?.Name ?? "General Fluency"}.
            Active weaknesses to naturally reinforce: {(context.ActiveWeaknesses.Count > 0 ? string.Join("; ", context.ActiveWeaknesses) : "Everyday collocations and sentence rhythm")}.

            Strict Rules:
            1. Produce exactly {clampedCount} everyday English sentences calibrated to CEFR {cefrLevel} (7 to 15 words each, clear punctuation, no weird symbols).
            2. Provide natural, fluent Vietnamese translations ('vietnameseMeaning') that accurately convey the full meaning without sounding robotic.
            3. Provide a clean US-English IPA transcription ('ipaTranscription') wrapped in /.../ slashes.
            4. Provide a concise, encouraging 1-sentence grammar or pronunciation tip ('grammarNote') tailored for Vietnamese learners.
            5. For each sentence, include 2 to 3 important content vocabulary words in 'focusWords' where each 'word' matches an exact standalone word from 'englishText' (lowercase/no punctuation), with its 'ipa' and short Vietnamese meaning 'meaningVi'.
            """;

        var userParts = new List<object>
        {
            new { text = $"Create a {clampedCount}-sentence {cefrLevel} learning quest deck on the topic '{topic}'." }
        };

        var responseSchema = new
        {
            type = "OBJECT",
            properties = new
            {
                title = new { type = "STRING" },
                description = new { type = "STRING" },
                topicTag = new { type = "STRING" },
                items = new
                {
                    type = "ARRAY",
                    items = new
                    {
                        type = "OBJECT",
                        properties = new
                        {
                            englishText = new { type = "STRING" },
                            vietnameseMeaning = new { type = "STRING" },
                            ipaTranscription = new { type = "STRING" },
                            grammarNote = new { type = "STRING" },
                            focusWords = new
                            {
                                type = "ARRAY",
                                items = new
                                {
                                    type = "OBJECT",
                                    properties = new
                                    {
                                        word = new { type = "STRING" },
                                        ipa = new { type = "STRING" },
                                        meaningVi = new { type = "STRING" }
                                    },
                                    required = new[] { "word", "ipa", "meaningVi" }
                                }
                            }
                        },
                        required = new[] { "englishText", "vietnameseMeaning", "ipaTranscription", "grammarNote", "focusWords" }
                    }
                }
            },
            required = new[] { "title", "description", "topicTag", "items" }
        };

        return await SendGeminiStructuredRequestAsync<GeneratedDictationDeckResult>(
            systemPrompt,
            userParts,
            responseSchema,
            cancellationToken);
    }

    internal static string AdaptivePlacementPracticeContext(StudentAiContextSummaryDto context)
    {
        var evidence=context.PlacementEvidence;
        if(evidence?.Skills is null) return "No structured adaptive-placement evidence is available.";
        return JsonSerializer.Serialize(new { evidence.EstimationStatus, evidence.MethodVersion,
            meaning="Provisional question-level evidence; never reuse protected Placement content for practice.",
            skills=evidence.Skills.Select(s=>new {s.SkillCode,s.Count,s.SupportedQuestionLevel,s.Bands}) });
    }

}
