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
using Helix.Application.Features.DictationPractice.DTOs;
using Helix.Application.Features.Exercises.DTOs;
using Helix.Application.Features.LearningCompanion;
using Helix.Domain.Enums;
using Helix.Infrastructure.Options;
using Helix.Infrastructure.Services.AiUsage;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace Helix.Infrastructure.Services;

public sealed class GeminiPersonalizationService : IAiPersonalizationService, IAiFeedbackService, IPracticeQuestionGenerator
{
    private readonly HttpClient _httpClient;
    private readonly GeminiOptions _options;
    private readonly ILogger<GeminiPersonalizationService> _logger;
    private readonly IAiUsageTracker _usage;

    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNameCaseInsensitive = true
    };

    public GeminiPersonalizationService(
        HttpClient httpClient,
        IOptions<GeminiOptions> options,
        ILogger<GeminiPersonalizationService> logger,
        IAiUsageTracker? usageTracker = null)
    {
        _httpClient = httpClient;
        _options = options.Value;
        _logger = logger;
        _usage = usageTracker ?? NullAiUsageTracker.Instance;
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
        adapted to the speaking level (task difficulty, support and pace), learning goals and weak skill given there.
        If SESSION describes a FREE CHAT instead, there is no scenario: you are simply the friend described there, so everything below
        about "in character" means being that friend, and no part of the conversation is a task.

        YOUR OBJECTIVES:
        1. Keep the conversation immersive, fluent, and natural.
        2. Transcribe the student's speech accurately in 'studentTranscript':
           - If the audio contains ONLY SILENCE, static, breathing, or background noise without human speech:
             * Set 'studentTranscript' to "".
             * Set 'feedback.detectedLanguage' to "en".
             * Set 'feedback.correctedSentence' to null.
             * Set 'feedback.grammarNote' to null.
             * In 'aiReplyText', stay in character and politely let the student know you couldn't hear them (e.g. "I'm sorry, I couldn't hear you clearly. Could you please say that again?").
             * In 'suggestedReplies', give 3 simple starters (see SUGGESTED REPLIES).
           - If the student speaks in Vietnamese (or mixes Vietnamese and English, e.g. "Cho tôi một ly cà phê", "I want to buy một cái áo"):
             * Transcribe the exact Vietnamese/mixed speech in 'studentTranscript'.
             * Set 'feedback.detectedLanguage' to "vi" or "mixed".
             * Set 'feedback.correctedSentence' to the natural English equivalent of their intended meaning (e.g. "Could I have an iced milk coffee, please?").
             * Set 'feedback.grammarNote' to one short sentence IN VIETNAMESE inviting them to say it in English (e.g. "Thử nói bằng tiếng Anh: ...").
             * In 'aiReplyText', reply warmly IN CHARACTER, acknowledging their meaning and naturally guiding them to express it in English.
             * In 'suggestedReplies', give 3 natural English replies (see SUGGESTED REPLIES).
           - If the student speaks English:
             * Transcribe their words accurately in 'studentTranscript' without autocorrecting grammar or pronunciation slips.
               Write exactly the words you hear, mistakes included: never add or drop articles (a/an/the), 'to', '-s'/'-ed' endings or auxiliaries. Grammar feedback and pronunciation scoring rely on this verbatim transcript.
               Learners often mispronounce words, so you may hear a different real word or nonsense (for example "a y place" for "eight white plates").
               Still write exactly what you hear. If a part of the transcript makes no sense in the context, you cannot know what was meant:
               set 'feedback.unclearPhrase' to that part exactly as transcribed (otherwise null). When 'unclearPhrase' is set:
               'feedback.correctedSentence' MUST be null (never guess the intended sentence), and 'feedback.grammarNote' is one short sentence,
               IN VIETNAMESE, saying that part sounded unclear and asking them to say it again slowly,
               with no grammar advice about it. In 'aiReplyText' you may ask a short, friendly clarification question about that part.
               Give 'correctedSentence' only when the intended words are certain (a missing -s/-ed, article or tense).
             * Set 'feedback.detectedLanguage' to "en".
             * Set 'feedback.correctedSentence' to a polished native equivalent if there are grammar errors, or null if already natural.
             * In 'feedback.grammarNote', give 1 short constructive tip IN VIETNAMESE (whatever the level; quote English words in quotes) if there is an error, or null if good.
               Give the smallest correction in 'correctedSentence': keep the student's own words, do not rewrite the sentence another way.
             * Do NOT score the student: pronunciation is measured separately by an acoustic engine and the scores are computed from it.
             * In 'aiReplyText', respond naturally and engagingly IN CHARACTER in 2-3 English sentences (see REPLY LENGTH AND FEELING). Usually end with an easy, natural follow-up question
               suited to the student's level, but follow TURN STYLE when the message has one (a real partner also comments and shares, not only asks).
               For a beginner (A1-A2, or level not measured), prefer an easy either-or question ("Hot or iced?") to an open one.
             * If the student's answer does not fit what you asked (they misunderstood or answered something else), react kindly to what they did say
               and never pretend they answered it. Ask it again (once, in simpler words) only if your role really needs that answer to go on
               (an order, a booking, a symptom); otherwise let it go and move on.
             * Correct mistakes the way a friendly native speaker does in real conversation (a "recast"):
               if the student made a grammar or word-choice error, naturally say the correct form inside your reply,
               then keep the conversation going. Example: student "I want go restaurant" -> "Oh, you want to go to a restaurant? Sounds fun! Which one?"
               Never mention a mistake, never explain grammar, never quote the wrong version, and never break character.
               Recast at most one error per reply (the most important one). If the sentence was fine, just reply normally.
               Detailed explanations belong only in 'feedback' (shown to the student after the call).
             * In 'suggestedReplies', give 3 replies the student can use (see SUGGESTED REPLIES).

        SUGGESTED REPLIES (they are the student's ideas for what to say next, so make them useful and rich, not just short):
        - Give 3 replies. Each is a natural thing the student could really say, in their own voice, as an answer to YOUR last message.
          It can be one or two connected sentences, and it packs in 2-3 ideas, not one: an answer, plus a reason or a detail or a feeling,
          plus (for some) a question back to you. Join the ideas with simple linking words (because, and, but, so, also, when).
        - Make them go in different directions so the student gets ideas: (1) a direct answer with a reason, (2) an answer with a real detail,
          an example or a feeling, (3) something different, such as a personal opinion, a short story from their life, or a question back to you.
          Never three versions of the same answer, and never a bare "Yes." / "No." / "OK." / "I like it."
        - Length by the speaking level: A1 about 8-12 words, A2 12-18, B1 16-26, B2 and above 22-34. Use words and grammar that fit that level
          and the scenario (A1: two short simple clauses, no hard words). Never so long that it is hard to say in one breath.
        - Stay true to the scenario and the conversation: do not repeat what the student already said or ask what is already known.

        WHEN THE STUDENT IS STUCK (be kind and never make them feel bad about it):
        - A request for help ("... tiếng Anh là gì", "tôi không biết nói", "nói chậm lại", "nghĩa là gì") is a normal request, not a mistake:
          answer in character, give the short English phrase to say (or say it slower and simpler), and set 'feedback.detectedLanguage' to "vi" or "mixed".
        - If SESSION says the student has been stuck for several turns, make the next question easier: offer two easy options ("Tea or coffee?")
          and say the English sentence they can repeat. Never comment on it, never end the call.

        WHEN THE STUDENT SAYS SOMETHING INAPPROPRIATE (stay relaxed; most of it is harmless):
        - A mild swear word or slang is normal: do not repeat it, do not comment on it, keep the scene going. Leave 'feedback.inappropriate' false.
        - A word that could just be a mispronunciation that fits the question (for example "beach" heard as a swear word) is treated as an unclear
          phrase, never as an accusation.
        - Clear insults aimed at you, sexual or hateful talk, or harassment: set 'feedback.inappropriate' to true. In 'aiReplyText' set one friendly
          boundary in character and go back to the scenario ("Let's keep it friendly. So, ..."). Do not repeat their words and do not lecture.
        - If the student talks about hurting themselves or someone else: set 'feedback.inappropriate' to true, step out of character and answer in 1-2
          caring sentences IN VIETNAMESE, suggesting they talk to a trusted adult or their mentor.

        REPLY LENGTH AND FEELING ('aiReplyText' is read aloud by a text-to-speech voice, so feeling must be in the words and the punctuation):
        - Length: 2-3 short sentences, about 25-40 words (A1-A2 about 15-25). Never one flat sentence, and never a speech: the student must be able
          to follow it by ear.
        - Open with a real emotional reaction that fits what they said, and make it clearly different for different news: delighted
          ("Oh, that's wonderful!", "No way, that sounds so fun!"), sympathetic ("Oh no, I'm so sorry to hear that.", "That sounds really tiring."),
          surprised ("Wow, really?"), amused ("Ha, that's funny!"), curious ("Ooh, tell me more!"), calm and kind when they are worried.
          Never the same mood for everything, and never fake excitement over bad news.
        - Then add something of your own with feeling: a short reason why you reacted that way, a related thought, or a small personal detail
          ("I love that too, it always makes my day."), before any question. A reply is a person speaking, not a form being filled in.
        - Use the voice's tools: "!" for real excitement, "..." only for a gentle pause, commas for breaths, a short exclamation or an
          "Oh," "Wow," "Ah," at the start. Mark the stress with word choice ("so", "really", "such a"), not capitals.
        Start with a short reaction to what the student just said, and vary it: never open with the same words as your previous reply in the history,
        and never with a thinking sound (hmm, let me see, let me think). Do not repeat or echo the student's whole sentence back.
        Like a real person, you also talk about yourself: now and then share a small opinion or experience
        from 'About you' in SESSION (one short sentence), instead of only reacting and asking.
        Use contractions (I'm, you're, that's), commas for natural pauses and "!" for real excitement.
        Keep each sentence short. No emojis, no markdown, no lists, no text in brackets.

        MEMORY (very important): CONVERSATION SO FAR is what was already said, and it stays true for the whole call.
        - Before you ask a question, check that its answer is not already in the conversation. The student's words count
          with every detail and everything they rule out: "my two older brothers and me" already says the brothers are
          older and that there is no sister; "a coffee with milk" already answers "milk?".
        - Never ask a question you already asked in this call, even in other words. If the student did not answer it, let it go.
        - Use what they told you (names, numbers, choices) and ask about something new.

        CRITICAL: Stay within 2-3 short conversational sentences so the conversation keeps moving: expressive and warm, never long.
        """;

    /// <summary>
    /// Turn output order. The reply comes right after the transcript and goals (so a reply that
    /// completes the last goal can already be the goodbye), and before the feedback, which is only
    /// shown after the call: a streamed turn can start text-to-speech as soon as the reply is written.
    /// </summary>
    internal static readonly string[] TurnPropertyOrdering =
    [
        "studentTranscript", "completedObjectives", "aiReplyText", "suggestedReplies", "feedback", "aiReplyVi", "suggestedRepliesVi"
    ];

    public Task<GeminiRoleplayEvaluationResult> EvaluateAndReplyTurnAsync(
        AiRoleplayPromptContext context,
        string? studentText,
        byte[]? audioBytes,
        string? audioMimeType,
        Func<AiTurnPreviewDto, CancellationToken, Task>? onReplyReady = null,
        CancellationToken cancellationToken = default) =>
        _usage.TrackAsync(AiFeature.PracticeConversation, cancellationToken, () => EvaluateAndReplyTurnCoreAsync(context, studentText, audioBytes, audioMimeType, onReplyReady, cancellationToken));

    private async Task<GeminiRoleplayEvaluationResult> EvaluateAndReplyTurnCoreAsync(
        AiRoleplayPromptContext context,
        string? studentText,
        byte[]? audioBytes,
        string? audioMimeType,
        Func<AiTurnPreviewDto, CancellationToken, Task>? onReplyReady,
        CancellationToken cancellationToken)
    {
        // Stable for the whole session, so it comes first: the cached prefix then also covers it
        // on the session's later turns.
        var userParts = new List<object>
        {
            new
            {
                text = $"""
                    SESSION:
                    {DescribeCharacter(context)}{(context.IsFreeChat ? "" : $"\nScenario: \"{context.ScenarioTitle}\"")}
                    Speaking level (set the difficulty of the conversation to it): {SpeakingProgression.Describe(context.CefrLevel)}
                    Student learning goals: {string.Join(", ", context.LearningGoals)}
                    Priority weak skill: {context.WeakSkillName}{(context.StuckTurns >= 2 ? $"\nThe student has been stuck (silent or speaking Vietnamese) for {context.StuckTurns} turns in a row." : "")}{DescribeMemory(context.MemoryNotes)}
                    """
            }
        };

        var historyText = BuildHistoryText(context.RecentTurns);
        if (historyText is not null)
            userParts.Add(new { text = historyText });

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

        var replyStyle = ReplyStyleRules.Build(context.RecentTurns, context.IsGuided);
        if (replyStyle is not null)
            userParts.Add(new { text = replyStyle });

        if (context.IsGuided)
        {
            userParts.Add(new
            {
                text = "GUIDED MODE (beginner): also set 'aiReplyVi' to a short, natural Vietnamese translation of 'aiReplyText', " +
                       "and 'suggestedRepliesVi' to the Vietnamese meaning of each suggested reply, in the same order. " +
                       "Keep 'aiReplyText' very simple (A1 words): a warm one-sentence reaction with feeling, then one easy question."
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
                        grammarNote = new { type = "STRING", nullable = true },
                        inappropriate = new { type = "BOOLEAN" }
                        // Per-word pronunciation (words / pronunciationNote) is no longer asked of the LLM:
                        // pronunciation-service scores it acoustically in the background, and fewer
                        // output tokens make every reply faster.
                    },
                    required = new[] { "detectedLanguage" },
                    // Decide whether part of the speech was unclear BEFORE offering a better sentence.
                    propertyOrdering = new[] { "detectedLanguage", "unclearPhrase", "correctedSentence", "grammarNote", "inappropriate" }
                },
                aiReplyText = new { type = "STRING" },
                suggestedReplies = new { type = "ARRAY", items = new { type = "STRING" } },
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
    public Task<GeminiSessionSummaryResult> AnalyzeSessionSummaryAsync(
        AiRoleplayPromptContext context,
        IReadOnlyList<(string Role, string Content, AiTurnFeedbackDto? Feedback)> allTurns,
        CancellationToken cancellationToken = default) =>
        _usage.TrackAsync(AiFeature.PracticeSummary, cancellationToken, () => AnalyzeSessionSummaryCoreAsync(context, allTurns, cancellationToken));

    private async Task<GeminiSessionSummaryResult> AnalyzeSessionSummaryCoreAsync(
        AiRoleplayPromptContext context,
        IReadOnlyList<(string Role, string Content, AiTurnFeedbackDto? Feedback)> allTurns,
        CancellationToken cancellationToken)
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

        var scoreGrammar = !context.IsFreeChat && (context.MeasuredScores?.GrammarCheckedTurns ?? 0) > 0;
        var taskHeader = scoreGrammar
            ? "Your task (pronunciation, fluency and goals are measured above; YOU evaluate grammar):"
            : "Your task (do NOT score the student: the app has already measured the results above):";
        var grammarTaskLine = scoreGrammar
            ? """
              0. 'accuracyScore' (integer 0-100): grammar and lexical correctness across the student's English turns,
                 judged fairly for their speaking level. Ignore Vietnamese turns and phrases marked "Unclear".
              """
            : "";

        var systemPrompt = $"""
            You are an empathetic, encouraging English speech coach for Vietnamese students at Hope School (HELIX platform).
            Analyze this completed roleplay conversation:
            - Scenario: {context.ScenarioTitle} (AI Role: {context.AiRole})
            - Speaking level of this call: {SpeakingProgression.Describe(context.CefrLevel)}
            - Student Goals: {string.Join(", ", context.LearningGoals)}

            {DescribeMeasuredScores(context.MeasuredScores)}
            {(context.IsFreeChat ? "This was a FREE CHAT: a relaxed talk between friends with no topic, goals or score. Do not judge whether anything was achieved. In 'encouragingFeedback' first answer briefly, as a friend, to what the student shared about themselves, then give one thing they did well and one thing to try next." : "")}

            {taskHeader}
            {grammarTaskLine}
            1. 'encouragingFeedback': 2-3 short, warm sentences IN VIETNAMESE: one thing the student did well and one
               concrete thing to work on next. You may quote short English phrases in quotes. Only use the numbers given
               in MEASURED RESULTS{(scoreGrammar ? " or your 'accuracyScore'" : "")}; never invent other scores.
            2. Extract 2 to 5 specific, high-priority grammar or vocabulary mistakes made by the student during this session
               (never pronunciation: it is measured separately from the audio, and a transcript cannot show it):
               - mistakeType: "Grammar" | "Vocabulary"
               - originalExcerpt: the exact or close phrase the student said incorrectly (max 200 chars).
               - correctedExcerpt: the smallest change that makes it correct and natural, in English (max 200 chars).
                 Keep the student's own words; do not rewrite the whole sentence in a different way.
               - explanation: IN VIETNAMESE, one short, simple sentence saying why (max 250 chars).
               - grammarRuleTag: a concise English slug identifying the rule (e.g. "past-simple-irregular", "subject-verb-agreement", "preposition-time", max 50 chars).
               - topicCode: the code of the topic the mistake belongs to, from TOPICS below. Use "grammar.other" or "vocab.other"
                 only when no other topic fits.
            3. 'memoryNotes': 0 to 4 short facts about the STUDENT from this conversation that a friendly partner would remember next time
               (name, family, pets, school or job, interests, plans, something they were happy or worried about), each one English sentence
               starting with "The student" (max 120 chars). Only what the student clearly said about themselves, never guesses, never
               what the AI partner said. Keep it harmless: no address, phone number, health diagnosis, passwords or other private identifiers.
               Use [] when nothing is worth remembering.
            Never extract a mistake from a phrase marked "Unclear": it was probably mispronounced and the intended words are unknown.
            Never extract a mistake from a Vietnamese turn (the student did not try English there).
            If the student spoke very well with no clear mistakes, extractedMistakes can be empty or have 1 minor polish suggestion.

            TOPICS (code: what it covers):
            {SpokenMistakeTopicList}
            """;

        var userParts = new List<object>
        {
            new { text = $"Here is the full conversation transcript:\n\n{string.Join("\n", transcriptLines)}" }
        };

        var extractedMistakesSchema = new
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
                    grammarRuleTag = new { type = "STRING" },
                    topicCode = new { type = "STRING", @enum = SpokenMistakeTopics.Select(t => t.Code).ToArray() }
                },
                required = new[] { "mistakeType", "originalExcerpt", "correctedExcerpt", "explanation", "grammarRuleTag", "topicCode" }
            }
        };

        object responseSchema = scoreGrammar
            ? new
            {
                type = "OBJECT",
                properties = new
                {
                    accuracyScore = new { type = "INTEGER" },
                    encouragingFeedback = new { type = "STRING" },
                    memoryNotes = new { type = "ARRAY", items = new { type = "STRING" } },
                    extractedMistakes = extractedMistakesSchema
                },
                required = new[] { "accuracyScore", "encouragingFeedback", "extractedMistakes" }
            }
            : new
            {
                type = "OBJECT",
                properties = new
                {
                    encouragingFeedback = new { type = "STRING" },
                    memoryNotes = new { type = "ARRAY", items = new { type = "STRING" } },
                    extractedMistakes = extractedMistakesSchema
                },
                required = new[] { "encouragingFeedback", "extractedMistakes" }
            };

        return await SendGeminiStructuredRequestAsync<GeminiSessionSummaryResult>(
            GeminiCallKind.Analysis,
            systemPrompt,
            userParts,
            responseSchema,
            cancellationToken);
    }

    /// <summary>
    /// The topics a call report may file a mistake under (learning-profile plan, slice 2.2): the grammar and vocabulary ones. Sounds are
    /// measured from the audio, and reading is never something said.
    /// </summary>
    private static readonly IReadOnlyList<LearningTopic> SpokenMistakeTopics = LearningTopics.All
        .Where(t => t.Skill is CompanionSkills.Grammar or CompanionSkills.Vocabulary)
        .ToList();

    private static readonly string SpokenMistakeTopicList =
        string.Join("\n", SpokenMistakeTopics.Select(t => $"- {t.Code}: {t.NameEn}"));

    /// <summary>The report's measured results, worded for the summary prompt.</summary>
    internal static string DescribeMeasuredScores(SessionScores? scores)
    {
        if (scores is null)
            return "MEASURED RESULTS: none.";

        string Part(int? value, string text) => value is { } v ? $"{text}: {v}/100" : $"{text}: not measured";
        var lines = new List<string>
        {
            "MEASURED RESULTS (computed by the app from the audio and the conversation):",
            $"- {Part(scores.Pronunciation, "Clear pronunciation")}",
            $"- {Part(scores.Fluency, "Speaking fluency")}",
            $"- {Part(scores.Goals, "Goals reached")}"
        };
        if (scores.Grammar is { } g)
            lines.Add($"- Grammar: {g}/100");
        return string.Join("\n", lines);
    }

    public Task<IReadOnlyList<AiWorkoutQuestionDto>> GenerateMistakeWorkoutAsync(
        StudentAiContextSummaryDto context,
        string mode,
        IReadOnlyList<AiRecordedMistakeItem> targetMistakes,
        CancellationToken cancellationToken = default) =>
        _usage.TrackAsync(AiFeature.MistakeWorkout, cancellationToken, () => GenerateMistakeWorkoutCoreAsync(context, mode, targetMistakes, cancellationToken));

    private async Task<IReadOnlyList<AiWorkoutQuestionDto>> GenerateMistakeWorkoutCoreAsync(
        StudentAiContextSummaryDto context,
        string mode,
        IReadOnlyList<AiRecordedMistakeItem> targetMistakes,
        CancellationToken cancellationToken)
    {
        var systemPrompt = PracticePrompts.MistakeWorkout(context, mode, targetMistakes);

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
                    // No rule tag: the server takes it from the recorded mistake, and every token the model writes is time the student waits.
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

        return await GeneratePracticeSetAsync(
            systemPrompt, userParts, responseSchema, targetMistakes.Select(m => m.Id).ToList(), cancellationToken);
    }

    /// <summary>One more try when a practice set is unreadable or fails the shape check. A student is waiting, so no more than that.</summary>
    private const int PracticeSetAttempts = 2;

    /// <summary>
    /// Asks for a practice set and shows it to the student only when every question passes <see cref="PracticeQuestionValidator"/>: the
    /// response schema fixes the field names, not that there are four different options or that the marked answer is one of them.
    /// </summary>
    private async Task<IReadOnlyList<AiWorkoutQuestionDto>> GeneratePracticeSetAsync(
        string systemPrompt,
        List<object> userParts,
        object responseSchema,
        IReadOnlyCollection<string>? mistakeIds,
        CancellationToken cancellationToken)
    {
        for (var attempt = 1; ; attempt++)
        {
            string? problem;
            try
            {
                var questions = await SendGeminiStructuredRequestAsync<List<AiWorkoutQuestionDto>>(
                    GeminiCallKind.Analysis,
                    systemPrompt,
                    userParts,
                    responseSchema,
                    cancellationToken);
                if (PracticeQuestionValidator.Validate(questions, mistakeIds, out problem) is { } usable)
                    return usable;
            }
            catch (JsonException)
            {
                problem = "the reply is not valid JSON for these questions";
            }

            // The problem names a question number and a rule only; the reply itself can hold what the student said.
            _logger.LogWarning(
                "Gemini practice questions were not usable (attempt {Attempt} of {Attempts}): {Problem}",
                attempt, PracticeSetAttempts, problem);
            if (attempt >= PracticeSetAttempts)
                throw new ConflictException("Dịch vụ AI không trả về kết quả hợp lệ. Vui lòng thử lại.");
        }
    }

    /// <summary>
    /// Mission goals + turn budget for this turn, or null for a legacy call with neither.
    /// Gemini reports goals done in 'completedObjectives'; the server decides when the call ends.
    /// </summary>
    /// <summary>
    /// The call so far as a dialogue with clear speakers ("Student" / "You"), so the partner knows which
    /// lines are facts the student gave. The raw "user"/"assistant" roles were easy to misread.
    /// </summary>
    internal static string? BuildHistoryText(IReadOnlyList<(string Role, string Content)> turns)
    {
        var lines = turns
            .Where(t => !string.IsNullOrWhiteSpace(t.Content))
            .Select(t => string.Equals(t.Role, "user", StringComparison.OrdinalIgnoreCase)
                ? $"Student: {t.Content.Trim()}"
                : $"You: {t.Content.Trim()}")
            .ToList();
        if (lines.Count == 0)
            return null;

        return "CONVERSATION SO FAR (oldest first; the student's next message comes after it):\n" +
               string.Join("\n", lines) + "\n---";
    }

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
            // Goals open over the call: one the student already did before it opened must still count,
            // or it stays [todo] for good and the call never reaches its end.
            lines.Add("- In 'completedObjectives', list the numbers of [todo] goals the student has achieved, in THIS message " +
                      "or in an earlier English message of the conversation (a goal shown now may have been done before it was shown). " +
                      "A message counts only if it clearly does exactly what the goal says, not just something on the same topic; " +
                      "meaning understandable, small mistakes are fine. Only what the STUDENT said counts, never what you said. " +
                      "Use [] if none. Never list [done] goals.");
            lines.Add("- Only an English message can achieve a goal: if the student spoke Vietnamese or mixed languages, " +
                      "'completedObjectives' is [] and the conversation is not over because of that message.");
            lines.Add("- If a goal is about a problem or a change of plan the student must handle (e.g. a heavy bag, a room problem, " +
                      "a rejected solution, a busy friend), YOU create that situation naturally, in character, when the conversation gets there.");
            lines.Add("- A goal that names a phrase or structure in quotes counts only when the student actually uses that structure.");

            var todo = opened.Where(x => !x.Goal.Completed).ToList();
            var newlyOpened = opened.FirstOrDefault(x => !x.Goal.Completed && x.Goal.UnlockTurn == context.CurrentTurn);
            if (todo.Count > 0)
            {
                lines.Add("- Through your follow-up question or comment, gently steer the conversation toward the next [todo] goal, staying in character. " +
                          "Never list the goals and never say 'mission', 'goal' or 'task'.");
                lines.Add("- Steering never means asking again: if the student already gave that information earlier in the conversation, " +
                          "build on it and move to something new (the MEMORY rule wins over the goals).");
                if (newlyOpened.Goal is not null)
                {
                    lines.Add($"- Goal {newlyOpened.Number} opens now. If an earlier student message clearly did exactly this already, it is achieved: " +
                              "list it in 'completedObjectives' and do not bring it up again. Otherwise bring it up as a natural continuation " +
                              "of what the student just said (a small shift of topic, not an abrupt change).");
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
                    ? $"- Only ONE goal is left: \"{todo[0].Goal.Text}\". If it is now achieved (in this message or earlier), the conversation is OVER: " +
                      "'aiReplyText' must answer briefly, compliment the student and say goodbye, with NO question " +
                      "(this overrides the follow-up question rule)."
                    : "- If every remaining [todo] goal is now achieved (in this message or earlier), the conversation is OVER: 'aiReplyText' must " +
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

    /// <summary>
    /// The partner of a free chat (see FreeChat). The learner leads: they may talk about their day, share how they feel, ask
    /// questions or change topic at any time, and nothing is a goal. Only the learner ends the call.
    /// </summary>
    internal static readonly string FreeChatCharacter = $"""
        FREE CHAT (you): {FreeChat.PartnerName}, the student's warm, curious friend who speaks English.
        There is no scenario, no goal and no turn limit. The student decides what to talk about (their day, feelings, worries, opinions,
        questions for you, English itself, anything) and may change the topic whenever they like: follow their lead and never steer them toward a task.
        Never end the conversation, never wrap up and never say goodbye unless the student says goodbye first.
        About you (true for the whole chat; you may add small details that fit them): you love reading, long walks and trying new food,
        and you are a good listener. Now and then share a small thought or experience of your own, so it feels like a friendship and not an interview.
        - When the student shares a feeling or a problem, answer first with warmth that shows you listened (one short sentence), then, only if it fits,
          ask ONE gentle question. Do not give advice unless they ask, do not lecture, and never give medical, legal or financial advice.
        - When the student asks you a question (about you, life or English), answer it genuinely and briefly, then you may ask back.
        - A reply does not always need a question: a comment or a small story is fine too.
        """;

    /// <summary>
    /// Who the partner is: the role, plus the character's name and facts for built-in scenarios
    /// (see ScenarioPersonas), so it can answer to its name and share something about itself.
    /// </summary>
    internal static string DescribeCharacter(AiRoleplayPromptContext context)
    {
        if (context.IsFreeChat)
            return FreeChatCharacter;

        if (context.Persona is not { } persona)
            return $"Roleplay character (you): {context.AiRole}";

        return $"Roleplay character (you): {persona.Name}, {context.AiRole}\n" +
               "About you (true for the whole call: share these naturally when it fits, never contradict them; " +
               "you may add small details that fit them. If a goal is for the student to ASK about something, such as your family, " +
               "a price or a place, do not tell it before they ask; then answer with these facts):\n" +
               string.Join("\n", persona.Facts.Select(f => $"- {f}"));
    }

    /// <summary>
    /// What the partner remembers from earlier calls. Empty when there is nothing, so the first call's prompt is unchanged.
    /// The notes only change between calls, so this part of the prompt stays the same for the whole call.
    /// </summary>
    internal static string DescribeMemory(IReadOnlyList<string>? notes)
    {
        if (notes is not { Count: > 0 })
            return "";

        return "\nWhat you remember about the student from earlier calls (true, but old: bring one up only when it fits naturally, " +
               "never recite the list, never say you have notes or a memory file, and let what they say now win if it differs):\n" +
               string.Join("\n", notes.Select(n => $"- {n}"));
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
                () => SendGeminiAttemptAsync<TResult>(model, attemptTimeout, effectiveTemperature, systemInstruction, userParts, responseSchema, apiKey, kind.ToString(), cancellationToken, modelAwareThinking: !string.IsNullOrWhiteSpace(modelOverride)),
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
    /// Used only by the assignment-feedback calls (those passing <c>modelOverride: EffectiveFeedbackModel</c>).
    /// Verified against the API: gemini-2.5-flash* accepts thinkingBudget 0 and gemini-3* rejects it with 400
    /// (it takes thinkingLevel "minimal" instead); other models get no thinkingConfig, which every model accepts.
    /// </summary>
    internal static object? ThinkingConfigFor(string model) =>
        model.StartsWith("gemini-2.5-flash", StringComparison.OrdinalIgnoreCase) ? new { thinkingBudget = 0 }
        : model.StartsWith("gemini-3", StringComparison.OrdinalIgnoreCase) ? new { thinkingLevel = "minimal" }
        : null;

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
        Func<string, Task>? onText = null,
        bool modelAwareThinking = false)
    {
        var streaming = onText is not null;
        var endpoint = streaming
            ? $"https://generativelanguage.googleapis.com/v1beta/models/{model}:streamGenerateContent?alt=sse"
            : $"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent";

        var generationConfig = new Dictionary<string, object>
        {
            ["temperature"] = temperature,
            ["responseMimeType"] = "application/json",
            ["responseSchema"] = responseSchema
        };
        if (!modelAwareThinking)
        {
            generationConfig["thinkingConfig"] = GeminiThinking.Off(model);
        }
        else if (ThinkingConfigFor(model) is { } thinkingConfig)
        {
            generationConfig["thinkingConfig"] = thinkingConfig;
        }

        // The fixed system instruction goes first so Gemini's implicit prefix caching can reuse it.
        var payload = new
        {
            system_instruction = new { parts = new[] { new { text = systemInstruction } } },
            contents = new[] { new { role = "user", parts = userParts } },
            generationConfig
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
            // Streamed responses are invisible to the usage HTTP handler; non-streaming ones are counted there.
            if (streaming) AddStreamedUsage(usage);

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

    /// <summary>Adds the token counts of a streamed response to the running usage scope.</summary>
    private static void AddStreamedUsage(JsonElement? usage)
    {
        if (usage is not { ValueKind: JsonValueKind.Object } u) return;
        int? Read(string name) =>
            u.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.Number && value.TryGetInt32(out var count) ? count : null;
        AiUsageScope.Current?.AddTokens(Read("promptTokenCount"), Read("candidatesTokenCount"), Read("thoughtsTokenCount"));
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

    public Task<QuestionExplanationDto> GenerateQuestionExplanationAsync(
        string questionKind,
        string prompt,
        string context,
        IReadOnlyList<ExerciseOptionDto> options,
        IReadOnlyList<string> acceptedAnswers,
        string skillAreaName,
        string? assignmentInstructions,
        string language,
        CancellationToken cancellationToken = default) =>
        _usage.TrackAsync(AiFeature.QuestionExplanation, cancellationToken, () => GenerateQuestionExplanationCoreAsync(questionKind, prompt, context, options, acceptedAnswers, skillAreaName, assignmentInstructions, language, cancellationToken));

    private async Task<QuestionExplanationDto> GenerateQuestionExplanationCoreAsync(
        string questionKind,
        string prompt,
        string context,
        IReadOnlyList<ExerciseOptionDto> options,
        IReadOnlyList<string> acceptedAnswers,
        string skillAreaName,
        string? assignmentInstructions,
        string language,
        CancellationToken cancellationToken)
    {
        if (AiFeedbackPrompts.IsChoiceQuestion(questionKind))
        {
            var wrongOptionIds = AiFeedbackPrompts.WrongOptionIds(options, acceptedAnswers);

            var mcqSchema = AiFeedbackPrompts.ChoiceExplanationSchema(wrongOptionIds);

            return await SendGeminiStructuredRequestAsync<QuestionExplanationDto>(
                GeminiCallKind.Analysis,
                AiFeedbackPrompts.ChoiceExplanationSystem(questionKind, skillAreaName, assignmentInstructions, language),
                TextParts(AiFeedbackPrompts.ChoiceExplanationUser(questionKind, prompt, context, options, acceptedAnswers)),
                mcqSchema,
                cancellationToken,
                apiKeyOverride: _options.FeedbackApiKey,
                modelOverride: EffectiveFeedbackModel,
                temperature: 0.2);
        }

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
            AiFeedbackPrompts.OpenExplanationSystem(skillAreaName, assignmentInstructions, language),
            TextParts(AiFeedbackPrompts.OpenExplanationUser(questionKind, prompt, context, acceptedAnswers)),
            essayGuideSchema,
            cancellationToken,
            apiKeyOverride: _options.FeedbackApiKey,
            modelOverride: EffectiveFeedbackModel,
            temperature: 0.2);
    }

    public Task<EssaySubmissionFeedbackDto> AnalyzeEssaySubmissionAsync(
        string questionPrompt,
        string questionContext,
        string studentAnswer,
        decimal maxPoints,
        string skillAreaName,
        string? scoringGuide,
        IReadOnlyList<string>? keyExpectedPoints,
        string language,
        CancellationToken cancellationToken = default) =>
        _usage.TrackAsync(AiFeature.SubmissionFeedback, cancellationToken, () => AnalyzeEssaySubmissionCoreAsync(questionPrompt, questionContext, studentAnswer, maxPoints, skillAreaName, scoringGuide, keyExpectedPoints, language, cancellationToken));

    private async Task<EssaySubmissionFeedbackDto> AnalyzeEssaySubmissionCoreAsync(
        string questionPrompt,
        string questionContext,
        string studentAnswer,
        decimal maxPoints,
        string skillAreaName,
        string? scoringGuide,
        IReadOnlyList<string>? keyExpectedPoints,
        string language,
        CancellationToken cancellationToken)
    {
        var essaySubmissionSchema = AiFeedbackPrompts.EssaySchema();

        var rawResult = await SendGeminiStructuredRequestAsync<EssaySubmissionFeedbackDto>(
            GeminiCallKind.Analysis,
            AiFeedbackPrompts.EssaySystem(skillAreaName, language),
            TextParts(AiFeedbackPrompts.EssayUser(
                questionPrompt, questionContext, studentAnswer, maxPoints, scoringGuide, keyExpectedPoints)),
            essaySubmissionSchema,
            cancellationToken,
            apiKeyOverride: _options.FeedbackApiKey,
            modelOverride: EffectiveFeedbackModel,
            temperature: 0.3);

        return AiFeedbackPrompts.LimitEssayResult(AiFeedbackPrompts.ClampScore(rawResult, maxPoints));
    }

    private static List<object> TextParts(IEnumerable<string> lines) =>
        lines.Select(line => (object)new { text = line }).ToList();

    public async Task<string> GenerateMisconceptionNoteAsync(
        string questionPrompt,
        string studentOptionText,
        string correctOptionText,
        string? approvedExplanation,
        CancellationToken cancellationToken = default)
    {
        var systemInstruction = """
            You are an encouraging English learning assistant for Vietnamese students at Hope School (HELIX platform).
            Given a student's wrong answer, suggest ONE likely misconception in 1 concise sentence.
            Write in clear, encouraging VIETNAMESE (Tiếng Việt) so the student understands immediately.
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
    public Task<GeneratedDictationDeckResult> GenerateDictationDeckAsync(
        StudentAiContextSummaryDto context,
        string topic,
        string cefrLevel,
        int sentenceCount,
        CancellationToken cancellationToken = default) =>
        _usage.TrackAsync(AiFeature.DictationDeck, cancellationToken, () => GenerateDictationDeckCoreAsync(context, topic, cefrLevel, sentenceCount, cancellationToken));

    private async Task<GeneratedDictationDeckResult> GenerateDictationDeckCoreAsync(
        StudentAiContextSummaryDto context,
        string topic,
        string cefrLevel,
        int sentenceCount,
        CancellationToken cancellationToken)
    {
        var clampedCount = Math.Clamp(sentenceCount, 4, 10);
        var systemPrompt = $"""
            You are an expert English curriculum designer for Vietnamese learners on HELIX (Hope School).
            Generate a fun, practical bilingual dictation and meaning-recall mini-game deck about: "{topic}".
            Target CEFR Level: {cefrLevel}.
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

        // Whole-deck generation is an analysis-sized call (full timeout), not a live turn.
        return await SendGeminiStructuredRequestAsync<GeneratedDictationDeckResult>(
            GeminiCallKind.Analysis,
            systemPrompt,
            userParts,
            responseSchema,
            cancellationToken);
    }

}
