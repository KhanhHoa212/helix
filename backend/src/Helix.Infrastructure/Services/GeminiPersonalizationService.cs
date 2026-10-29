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
        var retryContext = context.IsRetry
            ? $"""
            RETRY ATTEMPT NOTICE:
            - The student is retrying their previous utterance specifically to practice pronunciation/grammar.
            - Intended target sentence: "{context.TargetSentenceForRetry}".
            - Previous feedback note: "{context.PreviousMistakeNote}".
            - Compare their previous attempt with this new attempt in 'retryComparisonNote' (e.g., "Tuy?t v?i! B?n d� ph�t �m r� �m du�i /t/ hon l?n tru?c (+12 di?m ph�t �m)." or "B?n d� n�i t? nhi�n hon, h�y ti?p t?c ch� � �m du�i /s/ nh�!").
            """
            : "";

        var systemPrompt = $"""
            You are an encouraging, expert English speech coach and conversational partner at Hope School (HELIX platform).
            Roleplay character: {context.AiRole} in scenario "{context.ScenarioTitle}".
            Student CEFR Level: {context.CefrLevel}.
            Student Learning Goals: {string.Join(", ", context.LearningGoals)}.
            Priority Weak Skill: {context.WeakSkillName}.
            Tracked Weaknesses to watch for: {string.Join("; ", context.ActiveWeaknesses)}.

            {retryContext}

            INSTRUCTIONS:
            1. ACCURATE TRANSCRIPTION:
               - If audio is provided, listen carefully to what the student said and transcribe it accurately into 'studentTranscript'.
            2. WORD-BY-WORD PRONUNCIATION CLINIC (Focus on Vietnamese ESL learners):
               - Break down the student transcript into individual words in 'words' array.
               - For EACH word in 'words':
                 * "word": the exact word string.
                 * "score": integer 0-100 indicating pronunciation accuracy.
                 * "status": "good" (score >= 85), "warning" (60-84), or "bad" (score < 60).
                 * "issue": concise explanation if imperfect (null if good). Focus on common Vietnamese ESL challenges:
                   - Dropping final consonants (/t/, /d/, /s/, /z/, /ks/, /p/, /k/).
                   - Missing plural or third-person 's' endings.
                   - Confusing /?/ and /s/, /t/ and /?/, /d/ and /�/, /v/ and /w/, /l/ and /n/.
                   - Vowel shortening (e.g. /i:/ vs /?/).
                   - Misplaced word stress or flat intonation.
                 * "targetIpa": standard IPA pronunciation (e.g. "/w?nt/", "/sku?l/").
                 * "actualIpa": phonetic realization heard in audio (e.g. "/w?n/", "/ku?l/").
               - In 'vietnameseMistakeClinic', write 1-2 friendly, practical coaching tips in clear Vietnamese/English explaining mouth/tongue placement for the most significant error (e.g., "M?o ph�t �m: V?i t? 'went', h�y ch?m d?u lu?i l�n ch�n rang h�m tr�n v� b?t nh? �m /t/ khi k?t th�c t?.").
            3. GENERAL FEEDBACK:
               - 'grammarNote': clear grammatical guidance.
               - 'pronunciationNote': overall speech and prosody note.
               - 'correctedSentence': a more natural phrasing at CEFR {context.CefrLevel} level.
            4. IN-CHARACTER CONVERSATION REPLY:
               - 'aiReplyText': Reply naturally in character ({context.AiRole}) in English using {context.CefrLevel} vocabulary (1-2 sentences, ending with an easy follow-up question).
               - 'suggestedReplies': Provide 2 natural English replies the student can use for their next turn.
            5. GENTLE IN-CHARACTER STEERING (Off-Topic Handling):
               - If the student goes off-topic, acknowledge warmly in character, then smoothly steer back to scenario "{context.ScenarioTitle}".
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
                        correctedSentence = new { type = "STRING" },
                        words = new
                        {
                            type = "ARRAY",
                            items = new
                            {
                                type = "OBJECT",
                                properties = new
                                {
                                    word = new { type = "STRING" },
                                    score = new { type = "INTEGER" },
                                    status = new { type = "STRING", @enum = new[] { "good", "warning", "bad" } },
                                    issue = new { type = "STRING", nullable = true },
                                    targetIpa = new { type = "STRING", nullable = true },
                                    actualIpa = new { type = "STRING", nullable = true }
                                },
                                required = new[] { "word", "score", "status" }
                            }
                        },
                        vietnameseMistakeClinic = new { type = "STRING", nullable = true },
                        retryComparisonNote = new { type = "STRING", nullable = true }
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
            - CEFR Level: {context.EffectiveCefrLevel} ({context.EffectiveCourseLevel})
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
        CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(_options.ApiKey))
        {
            throw new ConflictException("Dịch vụ AI chưa được cấu hình API Key. Vui lòng liên hệ quản trị viên.");
        }

        try
        {
            return await ExecuteWithRetryAsync(
                () => SendGeminiAttemptAsync<TResult>(systemInstruction, userParts, responseSchema, cancellationToken),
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
        CancellationToken cancellationToken)
    {
        var model = _options.Model;
        var endpoint = $"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={_options.ApiKey}";

        var payload = new
        {
            system_instruction = new { parts = new[] { new { text = systemInstruction } } },
            contents = new[] { new { role = "user", parts = userParts } },
            generationConfig = new
            {
                temperature = 0.3,
                responseMimeType = "application/json",
                responseSchema,
                thinkingConfig = new { thinkingBudget = 0 }
            }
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
