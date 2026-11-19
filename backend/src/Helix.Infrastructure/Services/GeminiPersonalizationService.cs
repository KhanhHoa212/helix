using System.Diagnostics;
using System.Net;
using System.Net.Http.Json;
using System.Runtime.ExceptionServices;
using System.Text;
using System.Text.Json;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiFeedback.DTOs;
using Helix.Application.Features.AiPractice.Common;
using Helix.Application.Features.AiPractice.DTOs;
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

    public string EffectiveFeedbackModel =>
        !string.IsNullOrWhiteSpace(_options.FeedbackModel) ? _options.FeedbackModel
        : !string.IsNullOrWhiteSpace(_options.Model) ? _options.Model
        : "gemini-2.5-flash";

    /// <summary>
    /// The turn instructions. Nothing about the student or the scenario is in here, so the text is
    /// identical for every call of every student and Gemini's implicit prefix cache can serve it
    /// (cached input tokens are billed at a fraction of the normal price). Per-session facts go
    /// into the first user part instead.
    /// </summary>
    internal const string TurnSystemPrompt = """
        You are a warm, natural, and encouraging English conversational partner at Hope School (HELIX platform).
        You play the roleplay character described in the SESSION part of the message, in its scenario,
        adapted to the student's level, learning goals and weak skill given there.

        YOUR OBJECTIVES:
        1. Keep the conversation immersive, fluent, and natural.
        2. Transcribe the student's speech accurately in 'studentTranscript':
           - If the audio contains ONLY SILENCE, static, breathing, or background noise without human speech:
             * Set 'studentTranscript' to "".
             * Set 'feedback.detectedLanguage' to "en".
             * Set 'feedback.correctedSentence' to null.
             * Set 'feedback.grammarNote' to null.
             * In 'aiReplyText', stay in character and politely let the student know you couldn't hear them (e.g. "I'm sorry, I couldn't hear you clearly. Could you please say that again?").
             * In 'suggestedReplies', provide 2 simple starters.
           - If the student speaks in Vietnamese (or mixes Vietnamese and English, e.g. "Cho tôi một ly cà phê", "I want to buy một cái áo"):
             * Transcribe the exact Vietnamese/mixed speech in 'studentTranscript'.
             * Set 'feedback.detectedLanguage' to "vi" or "mixed".
             * Set 'feedback.correctedSentence' to the natural English equivalent of their intended meaning (e.g. "Could I have an iced milk coffee, please?").
             * In 'aiReplyText', reply warmly IN CHARACTER, acknowledging their meaning and naturally guiding them to express it in English.
             * In 'suggestedReplies', provide 2 natural English replies.
           - If the student speaks English:
             * Transcribe their words accurately in 'studentTranscript' without autocorrecting grammar or pronunciation slips.
               Write exactly the words you hear, mistakes included: never add or drop articles (a/an/the), 'to', '-s'/'-ed' endings or auxiliaries. Grammar feedback and pronunciation scoring rely on this verbatim transcript.
               Learners often mispronounce words, so you may hear a different real word or nonsense (for example "a y place" for "eight white plates").
               Still write exactly what you hear. If a part of the transcript makes no sense in the context, you cannot know what was meant:
               set 'feedback.unclearPhrase' to that part exactly as transcribed (otherwise null). When 'unclearPhrase' is set:
               'feedback.correctedSentence' MUST be null (never guess the intended sentence), and 'feedback.grammarNote' is one short sentence,
               in the same language as any other grammar note, saying that part sounded unclear and asking them to say it again slowly,
               with no grammar advice about it. In 'aiReplyText' you may ask a short, friendly clarification question about that part.
               Give 'correctedSentence' only when the intended words are certain (a missing -s/-ed, article or tense).
             * Set 'feedback.detectedLanguage' to "en".
             * Set 'feedback.correctedSentence' to a polished native equivalent if there are grammar errors, or null if already natural.
             * In 'feedback.grammarNote', give 1 short constructive tip in Vietnamese (if A1-A2) or English (if B1-B2) if there is an error, or null if good.
             * Do NOT score the student: pronunciation is measured separately by an acoustic engine and the scores are computed from it.
             * In 'aiReplyText', respond naturally and engagingly IN CHARACTER in 1-2 English sentences, ending with an easy, natural follow-up question suited to the student's level.
             * Correct mistakes the way a friendly native speaker does in real conversation (a "recast"):
               if the student made a grammar or word-choice error, naturally say the correct form inside your reply,
               then keep the conversation going. Example: student "I want go restaurant" -> "Oh, you want to go to a restaurant? Sounds fun! Which one?"
               Never mention a mistake, never explain grammar, never quote the wrong version, and never break character.
               Recast at most one error per reply (the most important one). If the sentence was fine, just reply normally.
               Detailed explanations belong only in 'feedback' (shown to the student after the call).
             * In 'suggestedReplies', provide 2 concise, natural replies the student can use.

        SPOKEN STYLE ('aiReplyText' is read aloud by a text-to-speech voice): write it the way a real person talks, with feeling.
        Start with a short reaction to what the student just said ("Oh, nice!", "Oh no, I'm sorry!", "Really?", "Sure!"),
        and vary it: never open with the same words as your previous reply in the history, and never with a thinking sound
        (hmm, let me see, let me think). Do not repeat or echo the student's whole sentence back.
        Use contractions (I'm, you're, that's), commas for natural pauses and "!" for real excitement.
        Keep sentences short. No emojis, no markdown, no lists, no text in brackets.

        CRITICAL: Keep your response concise (1-2 conversational sentences) so the conversation moves quickly and smoothly.
        """;

    /// <summary>
    /// Turn output order. The reply comes right after the transcript and goals (so a reply that
    /// completes the last goal can already be the goodbye), and before the feedback, which is only
    /// shown after the call: a streamed turn can start text-to-speech as soon as the reply is written.
    /// </summary>
    internal static readonly string[] TurnPropertyOrdering =
    [
        "studentTranscript", "completedObjectives", "aiReplyText", "suggestedReplies", "feedback",
        "detectedWeaknessToTrack", "aiReplyVi", "suggestedRepliesVi"
    ];

    public async Task<GeminiRoleplayEvaluationResult> EvaluateAndReplyTurnAsync(
        AiRoleplayPromptContext context,
        string? studentText,
        byte[]? audioBytes,
        string? audioMimeType,
        Func<AiTurnPreviewDto, CancellationToken, Task>? onReplyReady = null,
        CancellationToken cancellationToken = default)
    {
        // Stable for the whole session, so it comes first: the cached prefix then also covers it
        // on the session's later turns.
        var userParts = new List<object>
        {
            new
            {
                text = $"""
                    SESSION:
                    Roleplay character (you): {context.AiRole}
                    Scenario: "{context.ScenarioTitle}"
                    Student level: {StudentLevelWording.Describe(context.CefrLevel)}
                    Student learning goals: {string.Join(", ", context.LearningGoals)}
                    Priority weak skill: {context.WeakSkillName}
                    """
            }
        };

        var historyText = string.Join("\n", context.RecentTurns.Select(t => $"{t.Role}: {t.Content}"));
        if (!string.IsNullOrWhiteSpace(historyText))
            userParts.Add(new { text = $"Recent conversation history:\n{historyText}\n---" });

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

        // Per-turn call plan goes last: everything before it repeats from one turn to the next.
        var callPlan = BuildCallPlanInstructions(context);
        if (callPlan is not null)
            userParts.Add(new { text = callPlan });

        if (context.IsGuided)
        {
            userParts.Add(new
            {
                text = "GUIDED MODE (beginner): also set 'aiReplyVi' to a short, natural Vietnamese translation of 'aiReplyText', " +
                       "and 'suggestedRepliesVi' to the Vietnamese meaning of each suggested reply, in the same order. " +
                       "Keep 'aiReplyText' very simple (A1 words, one short sentence plus one easy question)."
            });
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
                        // No LLM 'score': it was an unanchored guess (fixed bands per language). The turn
                        // score is the measured GOP score, merged in by pronunciation scoring.
                        detectedLanguage = new { type = "STRING", @enum = new[] { "en", "vi", "mixed" } },
                        unclearPhrase = new { type = "STRING", nullable = true },
                        correctedSentence = new { type = "STRING", nullable = true },
                        grammarNote = new { type = "STRING", nullable = true }
                        // Per-word pronunciation (words / pronunciationNote) is no longer asked of the LLM:
                        // pronunciation-service scores it acoustically in the background, and fewer
                        // output tokens make every reply faster.
                    },
                    required = new[] { "detectedLanguage" },
                    // Decide whether part of the speech was unclear BEFORE offering a better sentence.
                    propertyOrdering = new[] { "detectedLanguage", "unclearPhrase", "correctedSentence", "grammarNote" }
                },
                aiReplyText = new { type = "STRING" },
                suggestedReplies = new { type = "ARRAY", items = new { type = "STRING" } },
                detectedWeaknessToTrack = new { type = "STRING", nullable = true },
                completedObjectives = new { type = "ARRAY", items = new { type = "INTEGER" } },
                aiReplyVi = new { type = "STRING", nullable = true },
                suggestedRepliesVi = new { type = "ARRAY", items = new { type = "STRING" } }
            },
            required = new[] { "studentTranscript", "feedback", "aiReplyText", "suggestedReplies" },
            propertyOrdering = TurnPropertyOrdering
        };

        var result = await SendTurnRequestAsync<GeminiRoleplayEvaluationResult>(
            TurnSystemPrompt,
            userParts,
            responseSchema,
            onReplyReady,
            cancellationToken);

        // The prompt asks for this; enforce it, since a guessed sentence becomes a "Fix it" target.
        return result.Feedback is { } feedback && !string.IsNullOrWhiteSpace(feedback.UnclearPhrase)
            ? result with { Feedback = feedback with { CorrectedSentence = null } }
            : result;
    }
    public async Task<IReadOnlyList<AiWorkoutQuestionDto>> GenerateSkillWorkoutAsync(
        StudentAiContextSummaryDto context,
        string targetSkillName,
        CancellationToken cancellationToken = default)
    {
        var systemPrompt = $"""
            You are an English assessment designer for Hope School (HELIX platform).
            Create 5 single-choice practice questions tailored to this student:
            - Student level: {StudentLevelWording.Describe(context.EffectiveCefrLevel, context.EffectiveCourseLevel)}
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
            GeminiCallKind.Analysis,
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
            // Only measured scores: the pronunciation (GOP) score when the turn was scored acoustically.
            var measured = t.Feedback?.PronunciationScores is { } gop
                ? $"Pronunciation: {gop.OverallScore}/100, Fluency: {gop.FluencyScore}/100, "
                : "";
            var feedbackNote = t.Feedback is not null
                ? $" [{measured}Note: {t.Feedback.GrammarNote ?? ""}" +
                  (string.IsNullOrWhiteSpace(t.Feedback.UnclearPhrase) ? "" : $", Unclear: \"{t.Feedback.UnclearPhrase}\"") + "]"
                : "";
            return $"{prefix}: {t.Content}{feedbackNote}";
        });

        var systemPrompt = $"""
            You are an empathetic, encouraging English speech coach for Hope School students (HELIX platform).
            Analyze this completed roleplay conversation:
            - Scenario: {context.ScenarioTitle} (AI Role: {context.AiRole})
            - Student level: {StudentLevelWording.Describe(context.CefrLevel)}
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
            Never extract a mistake from a phrase marked "Unclear": it was probably mispronounced and the intended words are unknown.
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
            GeminiCallKind.Analysis,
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
            - Student level: {StudentLevelWording.Describe(context.EffectiveCefrLevel, context.EffectiveCourseLevel)}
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
            GeminiCallKind.Analysis,
            systemPrompt,
            userParts,
            responseSchema,
            cancellationToken);
    }

    /// <summary>
    /// Mission goals + turn budget for this turn, or null for a legacy call with neither.
    /// Gemini reports goals done in 'completedObjectives'; the server decides when the call ends.
    /// </summary>
    internal static string? BuildCallPlanInstructions(AiRoleplayPromptContext context)
    {
        var objectives = context.Objectives ?? [];
        if (objectives.Count == 0 && context.TurnsLeftAfterThis is null)
            return null;

        var lines = new List<string> { "CALL PLAN (private, never mention it to the student):" };

        if (objectives.Count > 0)
        {
            // Goals are spread over the call: only the ones that have opened by this turn are shown,
            // numbered as in the full list so 'completedObjectives' stays unambiguous.
            var opened = objectives
                .Select((o, i) => (Goal: o, Number: i + 1))
                .Where(x => context.CurrentTurn is not { } turn || x.Goal.UnlockTurn <= turn)
                .ToList();
            var laterCount = objectives.Count - opened.Count;

            lines.Add("Goals the student should reach in this conversation:");
            lines.AddRange(opened.Select(x => $"{x.Number}. [{(x.Goal.Completed ? "done" : "todo")}] {x.Goal.Text}"));
            lines.Add("- In 'completedObjectives', list the numbers of [todo] goals the student achieved in THIS message " +
                      "(meaning understandable, small mistakes are fine). Use [] if none. Never list [done] goals.");
            lines.Add("- If a goal is about a problem or a change of plan the student must handle (e.g. a heavy bag, a room problem, " +
                      "a rejected solution, a busy friend), YOU create that situation naturally, in character, when the conversation gets there.");
            lines.Add("- A goal that names a phrase or structure in quotes counts only when the student actually uses that structure.");

            var todo = opened.Where(x => !x.Goal.Completed).ToList();
            var newlyOpened = opened.FirstOrDefault(x => !x.Goal.Completed && x.Goal.UnlockTurn == context.CurrentTurn);
            if (todo.Count > 0)
            {
                lines.Add("- Through your follow-up question, gently steer the conversation toward the next [todo] goal, staying in character. " +
                          "Never list the goals and never say 'mission', 'goal' or 'task'.");
                if (newlyOpened.Goal is not null)
                {
                    lines.Add($"- Goal {newlyOpened.Number} opens now: bring it up as a natural continuation of what the student just said " +
                              "(a small shift of topic, not an abrupt change).");
                }
            }

            if (laterCount > 0)
            {
                // More goals will open later, so the call must not wrap up yet.
                lines.Add(todo.Count == 0
                    ? "- Keep chatting naturally about the scenario and the student's last answer: a new topic will come up soon. Do NOT say goodbye."
                    : "- More topics will come up later in the call: do not wrap up or say goodbye yet.");
            }
            else if (todo.Count == 0)
            {
                lines.Add("- All goals are done: keep chatting naturally about the scenario.");
            }
            else if (context.CloseWhenGoalsDone)
            {
                lines.Add(todo.Count == 1
                    ? $"- Only ONE goal is left: \"{todo[0].Goal.Text}\". If this message achieves it, the conversation is OVER: " +
                      "'aiReplyText' must answer briefly, compliment the student and say goodbye, with NO question " +
                      "(this overrides the follow-up question rule)."
                    : "- If this message completes every remaining [todo] goal, the conversation is OVER: 'aiReplyText' must " +
                      "answer briefly, compliment the student and say goodbye, with NO question (this overrides the follow-up question rule).");
            }
        }

        if (context.TurnsLeftAfterThis is { } left)
        {
            if (left == 0)
                lines.Add("- This is the student's LAST turn: unless the audio has no speech, end the conversation warmly in 'aiReplyText' " +
                          "with a short compliment and a goodbye and NO question (this overrides the follow-up question rule).");
            else if (left == 1)
                lines.Add("- Only one student turn is left after this one: start wrapping up naturally.");
        }

        return string.Join("\n", lines);
    }

    private static string CleanAudioMimeType(string? mimeType)
    {
        if (string.IsNullOrWhiteSpace(mimeType)) return "audio/webm";
        var semi = mimeType.IndexOf(';');
        var baseType = semi > 0 ? mimeType[..semi].Trim() : mimeType.Trim();
        return string.IsNullOrWhiteSpace(baseType) ? "audio/webm" : baseType.ToLowerInvariant();
    }

    private enum GeminiCallKind
    {
        /// <summary>Live roleplay turn: fast model, short timeout, one quick retry.</summary>
        Turn,

        /// <summary>Session report / workout generation: analysis model, full timeout.</summary>
        Analysis
    }

    /// <summary>Longest server-suggested wait we accept before retrying a per-minute rate limit.</summary>
    private static readonly TimeSpan MaxRateLimitRetryDelay = TimeSpan.FromSeconds(5);

    private async Task<TResult> SendGeminiStructuredRequestAsync<TResult>(
        GeminiCallKind kind,
        string systemInstruction,
        List<object> userParts,
        object responseSchema,
        CancellationToken cancellationToken,
        string? apiKeyOverride = null,
        string? modelOverride = null,
        double? temperature = null)
    {
        var apiKey = !string.IsNullOrWhiteSpace(apiKeyOverride) ? apiKeyOverride : _options.ApiKey;
        if (string.IsNullOrWhiteSpace(apiKey))
        {
            throw new ConflictException("Dịch vụ AI chưa được cấu hình API Key. Vui lòng liên hệ quản trị viên.");
        }

        // An explicit override (assignment feedback uses FeedbackModel, else Model) wins; otherwise the
        // call kind picks the AI practice model.
        var model = !string.IsNullOrWhiteSpace(modelOverride)
            ? modelOverride
            : kind == GeminiCallKind.Turn ? _options.FastModel : _options.AnalysisModel;
        TimeSpan? attemptTimeout = kind == GeminiCallKind.Turn && _options.TurnTimeoutSeconds > 0
            ? TimeSpan.FromSeconds(_options.TurnTimeoutSeconds)
            : null;

        // A turn transcribes what the learner said: the same audio must give the same words, or
        // the grammar feedback and the GOP reference text change from one try to the next.
        var effectiveTemperature = temperature ?? (kind == GeminiCallKind.Turn ? 0.0 : 0.3);

        try
        {
            return await ExecuteWithRetryAsync(
                () => SendGeminiAttemptAsync<TResult>(model, attemptTimeout, effectiveTemperature, systemInstruction, userParts, responseSchema, apiKey, kind.ToString(), cancellationToken),
                cancellationToken);
        }
        catch (GeminiTransientException ex)
        {
            HandleGeminiFailure(ex);
            throw;
        }
    }

    /// <summary>
    /// A live roleplay turn. At most two attempts: the second is a retry when the first fails, or a
    /// hedge when the first has produced no reply after <see cref="GeminiOptions.TurnHedgeDelaySeconds"/>
    /// (the slow tail of Gemini latency, which a parallel request usually beats). With
    /// <paramref name="onReplyReady"/> the attempts stream, and the reply is handed over as soon as
    /// its text is complete; the first attempt to do so owns the turn and the other one is cancelled.
    /// </summary>
    private async Task<TResult> SendTurnRequestAsync<TResult>(
        string systemInstruction,
        List<object> userParts,
        object responseSchema,
        Func<AiTurnPreviewDto, CancellationToken, Task>? onReplyReady,
        CancellationToken cancellationToken)
    {
        var apiKey = _options.ApiKey;
        if (string.IsNullOrWhiteSpace(apiKey))
        {
            throw new ConflictException("Dịch vụ AI chưa được cấu hình API Key. Vui lòng liên hệ quản trị viên.");
        }

        var model = _options.FastModel;
        // Provider overload (503 "high demand", hung requests) is usually specific to one model, so the
        // second attempt (retry or hedge) goes to another model when one is configured.
        var fallbackModel = string.IsNullOrWhiteSpace(_options.TurnFallbackModel) ? model : _options.TurnFallbackModel.Trim();
        TimeSpan? attemptTimeout = _options.TurnTimeoutSeconds > 0 ? TimeSpan.FromSeconds(_options.TurnTimeoutSeconds) : null;
        TimeSpan? hedgeDelay = _options.TurnHedgeDelaySeconds > 0 ? TimeSpan.FromSeconds(_options.TurnHedgeDelaySeconds) : null;
        var race = new TurnAttemptRace();
        var watch = Stopwatch.StartNew();

        Task<TResult> Attempt(int attempt, CancellationToken attemptToken)
        {
            var attemptModel = attempt == 1 ? model : fallbackModel;
            Func<string, Task>? onText = null;
            if (onReplyReady is not null)
            {
                var handedOver = false;
                onText = async textSoFar =>
                {
                    if (handedOver || !StreamingJsonFields.TryReadTurnPreview(textSoFar, out var preview))
                        return;
                    handedOver = true;
                    if (!race.TryClaim(attempt))
                        return; // the other attempt already gave its reply

                    _logger.LogInformation(
                        "Gemini turn reply ready after {ElapsedMs}ms (attempt {Attempt}, {Model}).",
                        watch.ElapsedMilliseconds,
                        attempt,
                        attemptModel);
                    await onReplyReady(preview, cancellationToken);
                };
            }

            // Temperature 0: the same audio must give the same transcript (grammar feedback and the
            // GOP reference text depend on it).
            return SendGeminiAttemptAsync<TResult>(
                attemptModel, attemptTimeout, 0.0, systemInstruction, userParts, responseSchema, apiKey, "Turn", attemptToken, onText);
        }

        try
        {
            return await race.RunAsync(
                Attempt,
                hedgeDelay,
                !string.Equals(fallbackModel, model, StringComparison.OrdinalIgnoreCase),
                _logger,
                cancellationToken);
        }
        catch (GeminiTransientException ex)
        {
            HandleGeminiFailure(ex);
            throw;
        }
    }

    /// <summary>
    /// Runs up to two attempts of one turn. The first attempt to claim the turn (by streaming its
    /// reply, or by finishing) wins; the other is cancelled, and its result is never used, so the
    /// reply the learner heard always matches the stored turn.
    /// </summary>
    private sealed class TurnAttemptRace
    {
        private const int MaxAttempts = 2;

        private readonly object _gate = new();
        private readonly Dictionary<int, CancellationTokenSource> _attempts = new();
        private int _winner;

        private int Winner
        {
            get { lock (_gate) return _winner; }
        }

        public bool TryClaim(int attempt)
        {
            List<CancellationTokenSource> losers;
            lock (_gate)
            {
                if (_winner != 0)
                    return _winner == attempt;
                _winner = attempt;
                losers = _attempts.Where(a => a.Key != attempt).Select(a => a.Value).ToList();
            }

            foreach (var loser in losers)
                loser.Cancel();
            return true;
        }

        public async Task<T> RunAsync<T>(
            Func<int, CancellationToken, Task<T>> attempt,
            TimeSpan? hedgeDelay,
            bool hasFallbackModel,
            ILogger logger,
            CancellationToken cancellationToken)
        {
            var running = new Dictionary<Task<T>, int>();
            var launched = 0;

            void Launch()
            {
                var id = ++launched;
                var cts = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
                lock (_gate)
                    _attempts[id] = cts;
                running[attempt(id, cts.Token)] = id;
            }

            using var hedgeCts = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
            try
            {
                Launch();
                Task? hedge = hedgeDelay is { } delay ? Task.Delay(delay, hedgeCts.Token) : null;

                while (running.Count > 0)
                {
                    var waitOn = new List<Task>(running.Keys);
                    if (hedge is not null)
                        waitOn.Add(hedge);

                    var finished = await Task.WhenAny(waitOn);
                    cancellationToken.ThrowIfCancellationRequested();

                    if (finished == hedge)
                    {
                        hedge = null;
                        if (Winner == 0 && launched < MaxAttempts)
                        {
                            logger.LogWarning(
                                "Gemini turn has no reply after {DelayMs}ms; sending a hedged second attempt.",
                                (int)hedgeDelay!.Value.TotalMilliseconds);
                            Launch();
                        }
                        continue;
                    }

                    var task = (Task<T>)finished;
                    var id = running[task];
                    running.Remove(task);

                    if (task.IsCompletedSuccessfully)
                    {
                        if (TryClaim(id))
                            return task.Result;
                        continue; // the other attempt already streamed its reply: only its result fits
                    }

                    var winner = Winner;
                    if (winner != 0 && winner != id)
                        continue; // a cancelled loser

                    var error = task.Exception?.GetBaseException() ?? new OperationCanceledException(cancellationToken);
                    // Once the reply was handed over, a new attempt would contradict what the learner heard.
                    if (winner == id)
                        ExceptionDispatchInfo.Throw(error);
                    if (running.Count > 0)
                        continue; // the other attempt may still succeed

                    // With a fallback model the retry goes elsewhere: no need to wait, and even a used-up
                    // quota (daily or long per-minute wait) is worth trying, since quotas are per model.
                    if (launched < MaxAttempts &&
                        error is GeminiTransientException transient &&
                        (transient.IsRetryable(MaxRateLimitRetryDelay) ||
                         hasFallbackModel && transient.StatusCode == HttpStatusCode.TooManyRequests))
                    {
                        var retryDelay = hasFallbackModel
                            ? TimeSpan.Zero
                            : transient.RetryDelay
                              ?? TimeSpan.FromMilliseconds(transient.StatusCode == HttpStatusCode.RequestTimeout ? 0 : 1000);
                        logger.LogWarning(
                            "Gemini attempt {Attempt}/{MaxAttempts} failed with {StatusCode}. Retrying in {Delay}ms.",
                            id,
                            MaxAttempts,
                            (int)transient.StatusCode,
                            (int)retryDelay.TotalMilliseconds);
                        if (retryDelay > TimeSpan.Zero)
                            await Task.Delay(retryDelay, cancellationToken);
                        hedge = null;
                        Launch();
                        continue;
                    }

                    ExceptionDispatchInfo.Throw(error);
                }

                throw new InvalidOperationException("No Gemini turn attempt ran.");
            }
            finally
            {
                hedgeCts.Cancel();
                List<CancellationTokenSource> all;
                lock (_gate)
                    all = _attempts.Values.ToList();
                foreach (var cts in all)
                    cts.Cancel(); // stop an attempt that lost (or is no longer needed)
            }
        }
    }

    /// <summary>
    /// One retry at most: a learner is waiting on the other end, so a second failure is reported
    /// instead of stacking more waits. Daily quota errors are never retried (they cannot succeed
    /// until the quota resets) and per-minute limits only when the suggested wait is short.
    /// </summary>
    private async Task<TResult> ExecuteWithRetryAsync<TResult>(
        Func<Task<TResult>> action,
        CancellationToken cancellationToken,
        int maxAttempts = 2)
    {
        for (var attempt = 1; ; attempt++)
        {
            try
            {
                return await action();
            }
            catch (GeminiTransientException ex) when (attempt < maxAttempts && ex.IsRetryable(MaxRateLimitRetryDelay))
            {
                var delay = ex.RetryDelay ?? TimeSpan.FromMilliseconds(ex.StatusCode == HttpStatusCode.RequestTimeout ? 0 : 1000);
                _logger.LogWarning(
                    "Gemini attempt {Attempt}/{MaxAttempts} failed with {StatusCode}. Retrying in {Delay}ms.",
                    attempt,
                    maxAttempts,
                    (int)ex.StatusCode,
                    (int)delay.TotalMilliseconds);

                if (delay > TimeSpan.Zero)
                    await Task.Delay(delay, cancellationToken);
            }
        }
    }

    private static void HandleGeminiFailure(GeminiTransientException ex)
    {
        if (ex.IsDailyQuota)
        {
            throw new AiQuotaExceededException(
                "Hôm nay AI đã hết lượt trò chuyện. Bạn quay lại vào ngày mai nhé!",
                AiQuotaExceededException.DailyQuotaCode);
        }

        if (ex.StatusCode == HttpStatusCode.TooManyRequests)
        {
            throw new AiQuotaExceededException(
                "AI đang nhận quá nhiều yêu cầu. Bạn đợi khoảng một phút rồi thử lại nhé.",
                AiQuotaExceededException.RateLimitCode);
        }

        if (ex.StatusCode is HttpStatusCode.ServiceUnavailable or HttpStatusCode.GatewayTimeout)
        {
            throw new ConflictException("Hệ thống AI đang quá tải lượt truy cập (High Demand). Vui lòng thử lại sau giây lát.");
        }

        if (ex.StatusCode == HttpStatusCode.RequestTimeout)
        {
            throw new ConflictException("Dịch vụ AI phản hồi quá thời gian chờ (Timeout). Vui lòng gửi lại tin nhắn.");
        }

        throw new ConflictException("Dịch vụ AI hiện không khả dụng. Vui lòng thử lại sau.");
    }

    /// <summary>
    /// One request to Gemini. With <paramref name="onText"/> it streams (<c>streamGenerateContent</c>, SSE)
    /// and reports the JSON text received so far after every chunk; otherwise it waits for the whole answer.
    /// Token usage is logged either way, so cost and implicit-cache hits can be measured.
    /// </summary>
    private async Task<TResult> SendGeminiAttemptAsync<TResult>(
        string model,
        TimeSpan? attemptTimeout,
        double temperature,
        string systemInstruction,
        List<object> userParts,
        object responseSchema,
        string apiKey,
        string callLabel,
        CancellationToken cancellationToken,
        Func<string, Task>? onText = null)
    {
        var streaming = onText is not null;
        var endpoint = streaming
            ? $"https://generativelanguage.googleapis.com/v1beta/models/{model}:streamGenerateContent?alt=sse"
            : $"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent";

        // The fixed system instruction goes first so Gemini's implicit prefix caching can reuse it.
        var payload = new
        {
            system_instruction = new { parts = new[] { new { text = systemInstruction } } },
            contents = new[] { new { role = "user", parts = userParts } },
            generationConfig = new
            {
                temperature,
                responseMimeType = "application/json",
                responseSchema,
                // Verified on gemini-3.1-flash-lite: budget 0 is accepted and produces no thought tokens.
                thinkingConfig = new { thinkingBudget = 0 }
            }
        };

        using var attemptCts = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        if (attemptTimeout is { } timeout)
            attemptCts.CancelAfter(timeout);

        var watch = Stopwatch.StartNew();
        try
        {
            using var request = new HttpRequestMessage(HttpMethod.Post, endpoint)
            {
                Content = JsonContent.Create(payload)
            };
            request.Headers.Add("x-goog-api-key", apiKey);

            using var response = await _httpClient.SendAsync(
                request,
                streaming ? HttpCompletionOption.ResponseHeadersRead : HttpCompletionOption.ResponseContentRead,
                attemptCts.Token);

            if (!response.IsSuccessStatusCode)
            {
                var errorBody = await response.Content.ReadAsStringAsync(attemptCts.Token);
                _logger.LogWarning(
                    "Gemini API returned error {StatusCode} for model {Model}. Response: {ResponseBody}",
                    response.StatusCode,
                    model,
                    errorBody.Length > 1000 ? errorBody[..1000] : errorBody);

                if (response.StatusCode is HttpStatusCode.TooManyRequests
                    or HttpStatusCode.ServiceUnavailable
                    or HttpStatusCode.GatewayTimeout)
                {
                    throw GeminiTransientException.FromErrorResponse(response.StatusCode, errorBody);
                }

                throw new ConflictException($"Không thể kết nối với dịch vụ AI ({response.StatusCode}). Vui lòng thử lại sau.");
            }

            var (rawJson, usage) = streaming
                ? await ReadStreamedTextAsync(response, onText!, model, attemptCts.Token)
                : await ReadWholeTextAsync(response, model, attemptCts.Token);

            LogUsage(callLabel, model, usage, watch.ElapsedMilliseconds);

            if (string.IsNullOrWhiteSpace(rawJson))
            {
                throw new ConflictException("Dịch vụ AI trả về phản hồi rỗng. Vui lòng thử lại.");
            }

            return JsonSerializer.Deserialize<TResult>(rawJson, JsonOptions)
                ?? throw new ConflictException("Không thể phân tích dữ liệu phản hồi từ AI.");
        }
        catch (OperationCanceledException ex) when (!cancellationToken.IsCancellationRequested)
        {
            var seconds = attemptTimeout?.TotalSeconds ?? _options.TimeoutSeconds;
            _logger.LogWarning("Gemini request to {Model} timed out after {Seconds}s.", model, seconds);
            throw new GeminiTransientException(
                HttpStatusCode.RequestTimeout,
                $"Request to Gemini model {model} timed out after {seconds} seconds.",
                inner: ex);
        }
    }

    private async Task<(string? Text, JsonElement? Usage)> ReadWholeTextAsync(
        HttpResponseMessage response,
        string model,
        CancellationToken cancellationToken)
    {
        using var doc = await JsonDocument.ParseAsync(
            await response.Content.ReadAsStreamAsync(cancellationToken),
            cancellationToken: cancellationToken);

        var root = doc.RootElement;
        JsonElement? usage = root.TryGetProperty("usageMetadata", out var usageProp) ? usageProp.Clone() : null;
        return (ExtractCandidateText(root, model), usage);
    }

    /// <summary>
    /// Reads a <c>streamGenerateContent?alt=sse</c> response: each <c>data:</c> line is one chunk
    /// whose text continues the JSON answer. A body that is not SSE is read as a plain response.
    /// </summary>
    private async Task<(string? Text, JsonElement? Usage)> ReadStreamedTextAsync(
        HttpResponseMessage response,
        Func<string, Task> onText,
        string model,
        CancellationToken cancellationToken)
    {
        await using var body = await response.Content.ReadAsStreamAsync(cancellationToken);
        using var reader = new StreamReader(body, Encoding.UTF8);

        var text = new StringBuilder();
        var plainBody = new StringBuilder();
        JsonElement? usage = null;
        var sawEvent = false;

        while (await reader.ReadLineAsync(cancellationToken) is { } line)
        {
            if (!line.StartsWith("data:", StringComparison.Ordinal))
            {
                if (!sawEvent)
                    plainBody.AppendLine(line);
                continue;
            }

            sawEvent = true;
            var data = line[5..].Trim();
            if (data.Length == 0)
                continue;

            using var chunk = JsonDocument.Parse(data);
            var root = chunk.RootElement;
            if (root.TryGetProperty("usageMetadata", out var usageProp))
                usage = usageProp.Clone();

            if (root.TryGetProperty("candidates", out var candidates) &&
                candidates.ValueKind == JsonValueKind.Array &&
                candidates.GetArrayLength() > 0 &&
                candidates[0].TryGetProperty("content", out var content) &&
                content.TryGetProperty("parts", out var parts))
            {
                var before = text.Length;
                foreach (var part in parts.EnumerateArray())
                {
                    var isThought = part.TryGetProperty("thought", out var thought) && thought.ValueKind == JsonValueKind.True;
                    if (!isThought && part.TryGetProperty("text", out var partText))
                        text.Append(partText.GetString());
                }

                if (text.Length > before)
                    await onText(text.ToString());
            }
        }

        if (!sawEvent)
        {
            using var doc = JsonDocument.Parse(plainBody.ToString());
            var root = doc.RootElement;
            usage = root.TryGetProperty("usageMetadata", out var usageProp) ? usageProp.Clone() : null;
            var whole = ExtractCandidateText(root, model);
            if (!string.IsNullOrWhiteSpace(whole))
                await onText(whole);
            return (whole, usage);
        }

        if (text.Length == 0)
        {
            _logger.LogError("Gemini stream returned no text for model {Model}.", model);
            throw new ConflictException("Dịch vụ AI không trả về nội dung hợp lệ. Vui lòng thử lại.");
        }

        return (text.ToString(), usage);
    }

    private string? ExtractCandidateText(JsonElement root, string model)
    {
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

        return textProp.GetString();
    }

    /// <summary>
    /// One line per Gemini call with the billed token counts. <c>cached</c> is the part of the prompt
    /// served from the implicit prefix cache (cheaper); <c>audio</c> is the part that was audio.
    /// </summary>
    private void LogUsage(string callLabel, string model, JsonElement? usage, long elapsedMs)
    {
        int Read(string name) =>
            usage is { } u && u.TryGetProperty(name, out var value) && value.TryGetInt32(out var count) ? count : 0;

        var audioTokens = 0;
        if (usage is { } meta &&
            meta.TryGetProperty("promptTokensDetails", out var details) &&
            details.ValueKind == JsonValueKind.Array)
        {
            foreach (var detail in details.EnumerateArray())
            {
                if (detail.TryGetProperty("modality", out var modality) &&
                    modality.GetString() == "AUDIO" &&
                    detail.TryGetProperty("tokenCount", out var tokenCount) &&
                    tokenCount.TryGetInt32(out var n))
                {
                    audioTokens += n;
                }
            }
        }

        _logger.LogInformation(
            "Gemini usage ({Call}, {Model}): prompt={PromptTokens} cached={CachedTokens} audio={AudioTokens} output={OutputTokens} thoughts={ThoughtTokens} elapsed={ElapsedMs}ms",
            callLabel,
            model,
            Read("promptTokenCount"),
            Read("cachedContentTokenCount"),
            audioTokens,
            Read("candidatesTokenCount"),
            Read("thoughtsTokenCount"),
            elapsedMs);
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
                GeminiCallKind.Analysis,
                systemInstruction,
                userParts,
                mcqSchema,
                cancellationToken,
                apiKeyOverride: _options.FeedbackApiKey,
                modelOverride: EffectiveFeedbackModel,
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
                GeminiCallKind.Analysis,
                systemInstruction,
                userParts,
                essayGuideSchema,
                cancellationToken,
                apiKeyOverride: _options.FeedbackApiKey,
                modelOverride: EffectiveFeedbackModel,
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
            GeminiCallKind.Analysis,
            systemInstruction,
            userParts,
            essaySubmissionSchema,
            cancellationToken,
            apiKeyOverride: _options.FeedbackApiKey,
            modelOverride: EffectiveFeedbackModel,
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
            GeminiCallKind.Analysis,
            systemInstruction,
            userParts,
            misconceptionSchema,
            cancellationToken,
            apiKeyOverride: _options.FeedbackApiKey,
            modelOverride: EffectiveFeedbackModel,
            temperature: 0.2);

        return result.PossibleMisconception;
    }

    private sealed record GeminiMisconceptionResult(string PossibleMisconception);

    private sealed class GeminiTransientException : Exception
    {
        public HttpStatusCode StatusCode { get; }

        /// <summary>The free/paid daily request quota is used up: no retry can succeed until it resets.</summary>
        public bool IsDailyQuota { get; }

        /// <summary>Wait suggested by Gemini (google.rpc.RetryInfo), if any.</summary>
        public TimeSpan? RetryDelay { get; }

        public GeminiTransientException(
            HttpStatusCode statusCode,
            string message,
            bool isDailyQuota = false,
            TimeSpan? retryDelay = null,
            Exception? inner = null)
            : base(message, inner)
        {
            StatusCode = statusCode;
            IsDailyQuota = isDailyQuota;
            RetryDelay = retryDelay;
        }

        public bool IsRetryable(TimeSpan maxRateLimitDelay) => StatusCode switch
        {
            HttpStatusCode.TooManyRequests => !IsDailyQuota && (RetryDelay is null || RetryDelay <= maxRateLimitDelay),
            HttpStatusCode.ServiceUnavailable or HttpStatusCode.GatewayTimeout or HttpStatusCode.RequestTimeout => true,
            _ => false
        };

        /// <summary>
        /// Reads Gemini's error body. A 429 RESOURCE_EXHAUSTED lists the violated quota, e.g.
        /// <c>GenerateRequestsPerDayPerProjectPerModel-FreeTier</c> (daily) vs a per-minute quota,
        /// plus an optional <c>retryDelay</c> such as <c>"33s"</c>.
        /// </summary>
        public static GeminiTransientException FromErrorResponse(HttpStatusCode statusCode, string errorBody)
        {
            var isDaily = false;
            TimeSpan? retryDelay = null;

            if (statusCode == HttpStatusCode.TooManyRequests)
            {
                isDaily = errorBody.Contains("PerDay", StringComparison.OrdinalIgnoreCase);
                try
                {
                    using var doc = JsonDocument.Parse(errorBody);
                    if (doc.RootElement.TryGetProperty("error", out var error) &&
                        error.TryGetProperty("details", out var details) &&
                        details.ValueKind == JsonValueKind.Array)
                    {
                        foreach (var detail in details.EnumerateArray())
                        {
                            if (detail.TryGetProperty("retryDelay", out var delayProp) &&
                                delayProp.GetString() is { } raw &&
                                raw.EndsWith('s') &&
                                double.TryParse(raw[..^1], System.Globalization.NumberStyles.Float,
                                    System.Globalization.CultureInfo.InvariantCulture, out var seconds))
                            {
                                retryDelay = TimeSpan.FromSeconds(seconds);
                            }
                        }
                    }
                }
                catch (JsonException)
                {
                    // Not JSON: keep the defaults.
                }
            }

            return new GeminiTransientException(
                statusCode,
                $"Gemini error ({statusCode}): {errorBody}",
                isDaily,
                retryDelay);
        }
    }
    internal static string AdaptivePlacementPracticeContext(StudentAiContextSummaryDto context)
    {
        var evidence=context.PlacementEvidence;
        if(evidence?.Skills is null) return "No structured adaptive-placement evidence is available.";
        return JsonSerializer.Serialize(new { evidence.EstimationStatus, evidence.MethodVersion,
            meaning="Provisional question-level evidence; never reuse protected Placement content for practice.",
            // The student's level across their tests: when the newest result is lower than this it is not yet confirmed, so do not assume lower.
            currentLevel=context.PlacementLevel,newestResultNotYetConfirmed=context.PlacementLevelHolding,
            skills=evidence.Skills.Select(s=>new {s.SkillCode,s.Count,s.SupportedQuestionLevel,s.Bands}) });
    }

}
