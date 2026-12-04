using System.Diagnostics;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using Helix.Application.Contracts.Services;
using Helix.Domain.Enums;
using Helix.Infrastructure.Options;
using Helix.Infrastructure.Services.AiUsage;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace Helix.Infrastructure.Services;

/// <summary>
/// Writes natural conversational replies via Gemini grounded strictly on server-verified draft facts.
/// Uses zero thinking budget and a bounded timeout so fallback to deterministic copy is always instant and safe.
/// </summary>
public sealed partial class GeminiClassAssistantReplyWriter(
    HttpClient client,
    IOptions<GeminiOptions> gemini,
    IOptions<AssistantOptions> assistant,
    ILogger<GeminiClassAssistantReplyWriter>? logger = null,
    IAiUsageTracker? usageTracker = null) : IClassAssistantReplyWriter
{
    private readonly IAiUsageTracker _usage = usageTracker ?? NullAiUsageTracker.Instance;

    public static readonly TimeSpan Timeout = TimeSpan.FromSeconds(8);

    [GeneratedRegex("[\u00C0-\u1EF9]")]
    private static partial Regex VietnameseAccents();

    private static readonly object ReplySchema = new
    {
        type = "OBJECT",
        properties = new { reply = new { type = "STRING" } },
        required = new[] { "reply" },
        propertyOrdering = new[] { "reply" }
    };

    public bool IsConfigured => !string.IsNullOrWhiteSpace(gemini.Value.ApiKey)
        && GeminiClassAssistantInterpreter.Models(gemini.Value, assistant.Value).Count > 0;

    public Task<AssistantReplyWriteResult> WriteReplyAsync(AssistantReplyWriterContext context, CancellationToken ct) =>
        _usage.TrackAsync(AiFeature.AcademicAssistant, ct, () => WriteReplyCoreAsync(context, ct),
            result => result.Text is null);

    private async Task<AssistantReplyWriteResult> WriteReplyCoreAsync(AssistantReplyWriterContext context, CancellationToken ct)
    {
        var config = gemini.Value;
        var settings = assistant.Value;
        var models = GeminiClassAssistantInterpreter.Models(config, settings);
        if (string.IsNullOrWhiteSpace(config.ApiKey) || models.Count == 0)
            return new(null, null, null, null, 0);

        var prompt = BuildPrompt(context);
        var clock = Stopwatch.StartNew();
        using var budget = CancellationTokenSource.CreateLinkedTokenSource(ct);
        budget.CancelAfter(Timeout);

        foreach (var model in models)
        {
            if (budget.IsCancellationRequested) break;
            try
            {
                using var message = new HttpRequestMessage(HttpMethod.Post,
                    $"https://generativelanguage.googleapis.com/v1beta/models/{Uri.EscapeDataString(model)}:generateContent");
                message.Headers.Add("x-goog-api-key", config.ApiKey);
                var thinking = model.StartsWith("gemini-2.5-flash", StringComparison.OrdinalIgnoreCase);
                object generation = thinking
                    ? new
                    {
                        temperature = 0.35,
                        maxOutputTokens = 360,
                        responseMimeType = "application/json",
                        responseSchema = ReplySchema,
                        thinkingConfig = new { thinkingBudget = 0 }
                    }
                    : new
                    {
                        temperature = 0.35,
                        maxOutputTokens = 360,
                        responseMimeType = "application/json",
                        responseSchema = ReplySchema
                    };

                message.Content = JsonContent.Create(new
                {
                    contents = new[] { new { role = "user", parts = new[] { new { text = prompt } } } },
                    generationConfig = generation
                });

                using var response = await client.SendAsync(message, budget.Token);
                if (!response.IsSuccessStatusCode)
                {
                    var code = (int)response.StatusCode;
                    if (code is 429 or 404 || code >= 500) continue;
                    return new(null, model, null, null, (int)clock.ElapsedMilliseconds);
                }

                using var raw = await JsonDocument.ParseAsync(await response.Content.ReadAsStreamAsync(budget.Token),
                    cancellationToken: budget.Token);
                int? input = null, output = null;
                if (raw.RootElement.TryGetProperty("usageMetadata", out var usage))
                {
                    if (usage.TryGetProperty("promptTokenCount", out var p) && p.TryGetInt32(out var pt)) input = pt;
                    if (usage.TryGetProperty("candidatesTokenCount", out var c) && c.TryGetInt32(out var ct2)) output = ct2;
                }

                var candidate = raw.RootElement.GetProperty("candidates")[0];
                if (candidate.TryGetProperty("finishReason", out var reason) && reason.GetString() != "STOP")
                    continue;
                var json = string.Concat(candidate.GetProperty("content").GetProperty("parts").EnumerateArray()
                    .Where(part => part.TryGetProperty("text", out _)).Select(part => part.GetProperty("text").GetString()));
                var reply = ParseReply(json, context.Language);
                if (!string.IsNullOrWhiteSpace(reply))
                    return new(reply, model, input, output, (int)clock.ElapsedMilliseconds);
            }
            catch (OperationCanceledException) when (!ct.IsCancellationRequested)
            {
                logger?.LogWarning("Class assistant reply writer call to {Model} timed out.", model);
                break;
            }
            catch (Exception ex) when (ex is HttpRequestException or JsonException or KeyNotFoundException or InvalidOperationException or IndexOutOfRangeException)
            {
                logger?.LogWarning("Class assistant reply writer call to {Model} failed: {ExceptionType}.", model, ex.GetType().Name);
            }
        }

        return new(null, null, null, null, (int)clock.ElapsedMilliseconds);
    }

    internal static string BuildPrompt(AssistantReplyWriterContext ctx)
    {
        var sb = new StringBuilder();
        sb.AppendLine("You are HELIX Academic Assistant (Trợ lý học vụ HELIX), a warm, helpful AI assistant inside an English learning management platform.");
        sb.AppendLine($"Reply naturally in {(ctx.Language == "en" ? "English" : "Vietnamese")} like a capable human assistant chatting with a school coordinator/admin.");
        sb.AppendLine();
        sb.AppendLine("Strict rules:");
        sb.AppendLine("1. State ONLY facts from VERIFIED_STATE below. Never invent any course, program, mentor, date, slot, session count, ID, or database state.");
        sb.AppendLine("2. Never claim a program, course, or class is already created while drafting — records are only created after the user clicks the confirmation button in the summary table.");
        sb.AppendLine("3. NEVER repeat all fields from previous turns like a rigid form checklist! Acknowledge briefly ONLY what was newly captured in CHANGED_THIS_TURN.");
        sb.AppendLine("4. If BLOCKING_ISSUES is non-empty, clearly explain the exact problem in natural language, mention any quick-fix buttons below (QUICK_CHOICES) if relevant, and guide what value is needed.");
        sb.AppendLine("5. If CHANGED_THIS_TURN is empty on a provide_info turn and there are no blocking issues and canConfirm is false, politely let the user know you did not catch a value for ASKING_FIELD (give one short format example).");
        sb.AppendLine("6. If intent is off_topic: answer greetings, naming/level advice, or HELIX setup questions naturally and helpfully in 1-3 short sentences, or politely decline unrelated topics, then gently prompt for ASKING_FIELD.");
        sb.AppendLine("7. If canConfirm is true, warmly confirm everything is ready (state the exact sessionsPreviewCount if > 0, or note no sessions yet because mentor is deferred), and invite the coordinator to review the summary table below and click Confirm & Create.");
        sb.AppendLine("8. Output clean conversational plain text (1 to 4 concise sentences, no markdown code blocks or bullet dumps).");
        sb.AppendLine();
        sb.AppendLine("VERIFIED_STATE (JSON):");
        sb.AppendLine(JsonSerializer.Serialize(new
        {
            language = ctx.Language,
            intent = ctx.Intent.ToString(),
            activeTarget = ctx.ActiveTarget.ToString(),
            isBundle = ctx.IsBundle,
            creatingProgram = ctx.CreatingProgram,
            creatingCourse = ctx.CreatingCourse,
            changedThisTurn = ctx.ChangedThisTurn,
            knownSummary = ctx.KnownSummaryNonPii,
            askingField = ctx.AskingField,
            missingFields = ctx.MissingFields,
            blockingIssues = ctx.BlockingIssuesNonPii,
            warnings = ctx.WarningIssuesNonPii,
            quickChoices = ctx.AvailableChoiceLabelsNonPii,
            hasMentorChoicesBelow = ctx.HasMentorChoices,
            canConfirm = ctx.CanConfirm,
            sessionsPreviewCount = ctx.SessionsPreviewCount,
            mentorDeferred = ctx.MentorDeferred,
            hasMentorSelected = ctx.HasMentorSelected,
            effectiveProgramPeriod = ctx.EffectiveProgramPeriod,
            fallbackReference = ctx.FallbackReply
        }));
        if (ctx.RecentCoordinatorMessages.Count > 0)
        {
            sb.AppendLine();
            sb.AppendLine("Recent coordinator messages:");
            foreach (var msg in ctx.RecentCoordinatorMessages.TakeLast(4))
                sb.AppendLine($"- {msg}");
        }
        sb.AppendLine();
        sb.AppendLine("Latest coordinator message:");
        sb.AppendLine(ctx.CoordinatorMessage);
        return sb.ToString();
    }

    internal static string? ParseReply(string json, string language)
    {
        try
        {
            using var doc = JsonDocument.Parse(json);
            if (!doc.RootElement.TryGetProperty("reply", out var prop) || prop.ValueKind != JsonValueKind.String)
                return null;
            var text = prop.GetString()?.Trim();
            if (string.IsNullOrWhiteSpace(text)) return null;
            if (string.Equals(language, "en", StringComparison.OrdinalIgnoreCase) && VietnameseAccents().IsMatch(text))
                return null;
            return text;
        }
        catch (JsonException)
        {
            return null;
        }
    }
}
