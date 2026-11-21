using System.Text.Json;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiPractice.Common;
using Helix.Application.Features.AiPractice.DTOs;
using Helix.Infrastructure.Options;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace Helix.Infrastructure.Services;

/// <summary>
/// The two AI practice sets written by DeepSeek. The prompts are the ones Gemini gets (<see cref="PracticePrompts"/>); what differs is how
/// the answer is asked for and read: DeepSeek only offers a JSON object (not a schema and not an array), so the reply is asked for as
/// <c>{"questions":[...]}</c>, checked here, and asked for once more if it is not usable. A failure reaches the student as the same kind of
/// message as with Gemini. Nothing about the request or the reply is logged: they hold what the student said.
/// </summary>
public sealed class DeepSeekPracticeQuestionGenerator(
    HttpClient client, IOptions<DeepSeekOptions> options, ILogger<DeepSeekPracticeQuestionGenerator> logger) : IPracticeQuestionGenerator
{
    /// <summary>One more try when the answer is cut off or does not pass the check. A student is waiting, so no more than that.</summary>
    private const int Attempts = 2;

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    // Without this DeepSeek tends to write plain sentences whatever the level said: a learner measured at C1 got B1 questions in a trial.
    private const string Difficulty = """

        Match the difficulty to the level stated above. For a measured level, write questions a learner below that level would often get wrong,
        using structures typical of that level; do not fall back on simple A1 sentences. Where no level was measured, start easy.
        """;

    private const string SkillFormat = """

        Return the result as a single JSON object with exactly one field, "questions": an array of exactly 5 objects.
        Each object has these fields and no others:
        - "id": a unique string such as "q_1"
        - "skillAreaName": the skill the question practises, e.g. "Grammar"
        - "type": "SingleChoice"
        - "prompt": the question
        - "options": an array of exactly 4 objects {"id": "A" | "B" | "C" | "D", "content": "..."}
        - "acceptedAnswers": an array with the one correct option id, e.g. ["B"]
        - "explanation": why that answer is correct
        Output only the JSON object, with no text before or after it.
        """;

    private const string MistakeFormat = """

        Return the result as a single JSON object with exactly one field, "questions": an array of exactly 5 objects.
        Each object has these fields and no others: "id", "mistakeId" (an [ID: ...] given above, or null), "grammarRuleTag",
        "skillAreaName", "type" ("SingleChoice"), "prompt", "options" (exactly 4 objects {"id": "A" | "B" | "C" | "D", "content": "..."}),
        "acceptedAnswers" (an array with the one correct option id, e.g. ["B"]) and "explanation".
        Output only the JSON object, with no text before or after it.
        """;

    public Task<IReadOnlyList<AiWorkoutQuestionDto>> GenerateSkillWorkoutAsync(
        StudentAiContextSummaryDto context, string targetSkillName, CancellationToken cancellationToken = default) =>
        RunAsync(PracticePrompts.SkillWorkout(context, targetSkillName) + Difficulty + SkillFormat, mistakeIds: null, cancellationToken);

    public Task<IReadOnlyList<AiWorkoutQuestionDto>> GenerateMistakeWorkoutAsync(
        StudentAiContextSummaryDto context, string mode, IReadOnlyList<AiRecordedMistakeItem> targetMistakes, CancellationToken cancellationToken = default) =>
        RunAsync(PracticePrompts.MistakeWorkout(context, mode, targetMistakes) + Difficulty + MistakeFormat,
            targetMistakes.Select(m => m.Id).ToList(), cancellationToken);

    private async Task<IReadOnlyList<AiWorkoutQuestionDto>> RunAsync(string prompt, IReadOnlyCollection<string>? mistakeIds, CancellationToken ct)
    {
        var config = options.Value;
        for (var attempt = 1; ; attempt++)
        {
            DeepSeekReply reply;
            try
            {
                reply = await DeepSeekChat.SendJsonAsync(client, config, DeepSeekTask.Practice, prompt, ct);
            }
            catch (OperationCanceledException) when (!ct.IsCancellationRequested)
            {
                throw new ConflictException("Dịch vụ AI phản hồi quá thời gian chờ (Timeout). Vui lòng thử lại.");
            }

            if (reply.ErrorCode is { } code and not ("CATALOG_AI_INVALID_OUTPUT" or "CATALOG_AI_INCOMPLETE_OUTPUT"))
                throw ToException(code);

            // An unreadable or cut-off reply is treated like one that fails the check: try once more, then say so.
            string? problem = null;
            var questions = reply.ErrorCode is null ? Parse(reply.Text!, mistakeIds, out problem) : null;
            if (questions is not null) return questions;

            logger.LogWarning("DeepSeek practice questions were not usable (attempt {Attempt} of {Attempts}): {Problem}",
                attempt, Attempts, reply.ErrorCode ?? problem);
            if (attempt >= Attempts)
                throw new ConflictException("Dịch vụ AI không trả về kết quả hợp lệ. Vui lòng thử lại.");
        }
    }

    /// <summary>The questions in the reply, checked. The object form is what was asked for; a bare array is accepted too.</summary>
    internal static IReadOnlyList<AiWorkoutQuestionDto>? Parse(string text, IReadOnlyCollection<string>? mistakeIds, out string? problem)
    {
        problem = null;
        try
        {
            using var document = JsonDocument.Parse(text);
            var root = document.RootElement;
            var array = root.ValueKind == JsonValueKind.Array ? root
                : root.ValueKind == JsonValueKind.Object && root.TryGetProperty("questions", out var field) && field.ValueKind == JsonValueKind.Array ? field
                : (JsonElement?)null;
            if (array is null)
            {
                problem = "the reply has no questions array";
                return null;
            }
            var questions = array.Value.Deserialize<List<AiWorkoutQuestionDto>>(Json);
            return PracticeQuestionValidator.Validate(questions, mistakeIds, out problem);
        }
        catch (JsonException)
        {
            problem = "the reply is not valid JSON for these questions";
            return null;
        }
    }

    /// <summary>The same kind of message the student gets from Gemini: a quota or rate limit is its own exception, everything else a conflict.</summary>
    internal static Exception ToException(string providerCode) => providerCode switch
    {
        "CATALOG_AI_NOT_CONFIGURED" => new ConflictException("Dịch vụ AI chưa được cấu hình API Key. Vui lòng liên hệ quản trị viên."),
        "CATALOG_AI_ACCESS_DENIED" => new ConflictException("Không thể kết nối với dịch vụ AI. Vui lòng liên hệ quản trị viên."),
        // Prepaid balance does not come back on its own, unlike a daily quota, so the student is told to ask an administrator.
        "CATALOG_AI_BALANCE_EXHAUSTED" => new ConflictException("Dịch vụ AI tạm thời hết hạn mức. Vui lòng liên hệ quản trị viên."),
        "CATALOG_AI_RATE_LIMITED" => new AiQuotaExceededException(
            "AI đang nhận quá nhiều yêu cầu. Bạn đợi khoảng một phút rồi thử lại nhé.", AiQuotaExceededException.RateLimitCode),
        "CATALOG_AI_UNAVAILABLE" => new ConflictException("Hệ thống AI đang quá tải lượt truy cập (High Demand). Vui lòng thử lại sau giây lát."),
        _ => new ConflictException("Dịch vụ AI hiện không khả dụng. Vui lòng thử lại sau."),
    };
}
