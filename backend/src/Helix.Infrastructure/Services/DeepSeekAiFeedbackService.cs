using System.Text;
using System.Text.Json;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiFeedback.DTOs;
using Helix.Application.Features.Exercises.DTOs;
using Helix.Infrastructure.Options;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace Helix.Infrastructure.Services;

/// <summary>
/// Assignment AI feedback on DeepSeek (or any OpenAI-compatible gateway set in <c>DeepSeek:BaseUrl</c>).
/// Uses the same prompts as the Gemini implementation (<see cref="AiFeedbackPrompts"/>). DeepSeek has no enforced
/// response schema, so the expected JSON is described in the prompt and every reply is validated and bounded here:
/// a reply that does not fit is rejected instead of being stored as feedback.
/// </summary>
public sealed class DeepSeekAiFeedbackService(
    HttpClient client,
    IOptions<DeepSeekOptions> options,
    ILogger<DeepSeekAiFeedbackService> logger) : IAiFeedbackService
{
    // Bounds match what a Mentor may release to a student (ApproveSubmissionAiFeedbackCommandValidator), so AI
    // output can always be approved as written.
    internal const int MaxTextChars = 2000;
    internal const int MaxListItems = 15;
    internal const int MaxListItemChars = 500;

    // Models sometimes quote numbers ("7"); accept that rather than discard an otherwise valid evaluation.
    private static readonly JsonSerializerOptions ReadOptions = new()
    {
        PropertyNameCaseInsensitive = true,
        NumberHandling = System.Text.Json.Serialization.JsonNumberHandling.AllowReadingFromString
    };

    public string EffectiveFeedbackModel => options.Value.Model;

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
        if (AiFeedbackPrompts.IsChoiceQuestion(questionKind))
        {
            var wrongOptionIds = AiFeedbackPrompts.WrongOptionIds(options, acceptedAnswers);
            var optionKeys = string.Join(", ", wrongOptionIds.Select(id => JsonSerializer.Serialize(id) + ": \"string\""));
            var shape = wrongOptionIds.Count == 0
                ? """{"explanation": "string"}"""
                : """{"explanation": "string", "incorrectOptionExplanations": {""" + optionKeys + "}}";
            var reply = await SendAsync(
                AiFeedbackPrompts.ChoiceExplanationSystem(questionKind, skillAreaName, assignmentInstructions),
                AiFeedbackPrompts.ChoiceExplanationUser(questionKind, prompt, context, options, acceptedAnswers),
                shape,
                cancellationToken);
            return ValidateChoiceExplanation(Parse<ExplanationReply>(reply), wrongOptionIds);
        }

        var openReply = await SendAsync(
            AiFeedbackPrompts.OpenExplanationSystem(skillAreaName, assignmentInstructions),
            AiFeedbackPrompts.OpenExplanationUser(questionKind, prompt, context, acceptedAnswers),
            """{"explanation": "string", "scoringGuide": "string", "keyExpectedPoints": ["string"], "commonStudentErrors": ["string"], "feedbackGuidance": "string"}""",
            cancellationToken);
        return ValidateOpenExplanation(Parse<ExplanationReply>(openReply));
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
        var reply = await SendAsync(
            AiFeedbackPrompts.EssaySystem(skillAreaName),
            AiFeedbackPrompts.EssayUser(questionPrompt, questionContext, studentAnswer, maxPoints, scoringGuide, keyExpectedPoints),
            $$"""{"suggestedPoints": number between 0 and {{maxPoints}}, "evaluationSummary": "string", "grammarIssues": ["string"], "vocabularyNotes": ["string"], "strengths": ["string"], "improvements": ["string"], "contentAnalysis": "string"}""",
            cancellationToken);
        return AiFeedbackPrompts.ClampScore(ValidateEssay(Parse<EssayReply>(reply)), maxPoints);
    }

    private async Task<string> SendAsync(
        string system, IReadOnlyList<string> userLines, string jsonShape, CancellationToken cancellationToken)
    {
        var config = options.Value;
        var user = new StringBuilder()
            .AppendJoin("\n\n", userLines)
            .Append("\n\nRespond with one JSON object of exactly this shape (no markdown, no extra keys):\n")
            .Append(jsonShape)
            .ToString();

        DeepSeekReply reply;
        try
        {
            reply = await DeepSeekChat.SendJsonAsync(client, config, DeepSeekTask.Feedback, user, cancellationToken, system);
        }
        catch (OperationCanceledException) when (!cancellationToken.IsCancellationRequested)
        {
            // The HttpClient timeout, not the caller: report it like any other provider failure. Letting it escape as a
            // cancellation would abort a whole feedback batch instead of one question.
            logger.LogWarning("Assignment AI feedback timed out on model {Model}.", config.Model);
            throw new ConflictException("Dịch vụ AI phản hồi quá thời gian chờ (Timeout). Vui lòng thử lại.");
        }

        if (reply.ErrorCode is not null)
        {
            // Code and model only: the provider body can echo the request (a student's essay).
            logger.LogWarning("Assignment AI feedback failed with {Code} on model {Model}.", reply.ErrorCode, config.Model);
            throw ToException(reply.ErrorCode);
        }

        return reply.Text!;
    }

    internal static Exception ToException(string code) => code switch
    {
        "CATALOG_AI_NOT_CONFIGURED" => new ConflictException("Dịch vụ AI chưa được cấu hình. Vui lòng liên hệ quản trị viên."),
        "CATALOG_AI_RATE_LIMITED" => new AiQuotaExceededException(
            "AI đang nhận quá nhiều yêu cầu. Vui lòng đợi khoảng một phút rồi thử lại.", AiQuotaExceededException.RateLimitCode),
        "CATALOG_AI_BALANCE_EXHAUSTED" => new ConflictException("Tài khoản dịch vụ AI đã hết số dư. Vui lòng liên hệ quản trị viên."),
        "CATALOG_AI_ACCESS_DENIED" => new ConflictException("Dịch vụ AI từ chối truy cập (API key không hợp lệ). Vui lòng liên hệ quản trị viên."),
        "CATALOG_AI_MODEL_UNAVAILABLE" => new ConflictException("Model AI đã cấu hình không khả dụng. Vui lòng liên hệ quản trị viên."),
        "CATALOG_AI_UNAVAILABLE" => new ConflictException("Hệ thống AI đang quá tải. Vui lòng thử lại sau giây lát."),
        "CATALOG_AI_INCOMPLETE_OUTPUT" or "CATALOG_AI_INVALID_OUTPUT" => InvalidOutput(),
        _ => new ConflictException("Dịch vụ AI hiện không khả dụng. Vui lòng thử lại sau.")
    };

    private static ConflictException InvalidOutput() =>
        new("AI trả về kết quả không hợp lệ. Vui lòng thử lại.");

    private static T Parse<T>(string json) where T : class
    {
        try
        {
            return JsonSerializer.Deserialize<T>(json, ReadOptions) ?? throw InvalidOutput();
        }
        catch (JsonException)
        {
            throw InvalidOutput();
        }
    }

    internal static QuestionExplanationDto ValidateChoiceExplanation(ExplanationReply reply, IReadOnlyList<string> wrongOptionIds)
    {
        var explanation = RequiredText(reply.Explanation);

        // Keep only explanations for real wrong options, keyed by the option's own id; never one for a correct answer.
        var byId = wrongOptionIds.ToDictionary(id => id, id => id, StringComparer.OrdinalIgnoreCase);
        var incorrect = (reply.IncorrectOptionExplanations ?? new Dictionary<string, string?>())
            .Where(pair => byId.ContainsKey(pair.Key.Trim()) && !string.IsNullOrWhiteSpace(pair.Value))
            .GroupBy(pair => byId[pair.Key.Trim()], StringComparer.Ordinal)
            .ToDictionary(g => g.Key, g => Bound(g.First().Value!), StringComparer.Ordinal);

        return new QuestionExplanationDto(explanation, incorrect.Count > 0 ? incorrect : null);
    }

    internal static QuestionExplanationDto ValidateOpenExplanation(ExplanationReply reply) =>
        new(
            Explanation: RequiredText(reply.Explanation),
            ScoringGuide: OptionalText(reply.ScoringGuide),
            KeyExpectedPoints: BoundList(reply.KeyExpectedPoints),
            CommonStudentErrors: BoundList(reply.CommonStudentErrors),
            FeedbackGuidance: OptionalText(reply.FeedbackGuidance));

    internal static EssaySubmissionFeedbackDto ValidateEssay(EssayReply reply)
    {
        // A missing score must not silently become 0 points.
        if (reply.SuggestedPoints is not { } points)
        {
            throw InvalidOutput();
        }

        return new EssaySubmissionFeedbackDto(
            SuggestedPoints: points,
            EvaluationSummary: RequiredText(reply.EvaluationSummary),
            GrammarIssues: BoundList(reply.GrammarIssues),
            VocabularyNotes: BoundList(reply.VocabularyNotes),
            Strengths: BoundList(reply.Strengths),
            Improvements: BoundList(reply.Improvements),
            ContentAnalysis: OptionalText(reply.ContentAnalysis));
    }

    private static string RequiredText(string? value) =>
        string.IsNullOrWhiteSpace(value) ? throw InvalidOutput() : Bound(value);

    private static string? OptionalText(string? value) =>
        string.IsNullOrWhiteSpace(value) ? null : Bound(value);

    private static string Bound(string value, int max = MaxTextChars)
    {
        var trimmed = value.Trim();
        return trimmed.Length <= max ? trimmed : trimmed[..max];
    }

    private static IReadOnlyList<string> BoundList(IReadOnlyList<string?>? items) =>
        (items ?? [])
            .Where(item => !string.IsNullOrWhiteSpace(item))
            .Take(MaxListItems)
            .Select(item => Bound(item!, MaxListItemChars))
            .ToList();

    internal sealed record ExplanationReply(
        string? Explanation,
        Dictionary<string, string?>? IncorrectOptionExplanations,
        string? ScoringGuide,
        IReadOnlyList<string?>? KeyExpectedPoints,
        IReadOnlyList<string?>? CommonStudentErrors,
        string? FeedbackGuidance);

    internal sealed record EssayReply(
        decimal? SuggestedPoints,
        string? EvaluationSummary,
        IReadOnlyList<string?>? GrammarIssues,
        IReadOnlyList<string?>? VocabularyNotes,
        IReadOnlyList<string?>? Strengths,
        IReadOnlyList<string?>? Improvements,
        string? ContentAnalysis);
}
