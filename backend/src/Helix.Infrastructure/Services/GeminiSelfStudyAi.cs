using System.Net.Http.Json;
using System.Text.Json;
using Helix.Application.Contracts.Services;
using Helix.Infrastructure.Options;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace Helix.Infrastructure.Services;

/// <summary>Writes self-study questions with Gemini. Only self-study content is sent; see <see cref="SelfStudyWriteRequest"/>.</summary>
public sealed class GeminiSelfStudyQuestionWriter(HttpClient client, IOptions<GeminiOptions> gemini, IOptions<SelfStudyAiOptions> selfStudy,
    ILogger<GeminiSelfStudyQuestionWriter>? logger = null) : ISelfStudyQuestionWriter
{
    public async Task<SelfStudyWriteResult> WriteAsync(SelfStudyWriteRequest request, CancellationToken cancellationToken = default)
    {
        var model = SelfStudyGemini.Model(selfStudy.Value.Model, gemini.Value);
        SelfStudyWriteResult Failed(string code) => new("Failed", model, SelfStudyAiContent.WriterPromptVersion, [], code);
        if (!SelfStudyAiContent.HasGuide(request.Skill, request.Level)) return Failed("SELF_STUDY_AI_NOT_WRITTEN");

        var reply = await SelfStudyGemini.AskAsync(client, gemini.Value, model, SelfStudyAiContent.WriterSystemPrompt(request),
            SelfStudyAiContent.WriterUserPrompt(request), SelfStudyAiContent.WriterSchema(request.Labels), temperature: 0.4, thinkingBudget: 0,
            "writer", logger, cancellationToken);
        if (reply.ErrorCode is { } error) return Failed(error);
        try
        {
            return SelfStudyAiContent.ReadWritten(reply.Text!) is { } questions
                ? new("Succeeded", model, SelfStudyAiContent.WriterPromptVersion, questions)
                : Failed("CATALOG_AI_INVALID_OUTPUT");
        }
        catch (JsonException) { return Failed("CATALOG_AI_INVALID_OUTPUT"); }
    }
}

/// <summary>Judges every option in the blank with Gemini, without the answer key.</summary>
public sealed class GeminiSelfStudyOptionJudge(HttpClient client, IOptions<GeminiOptions> gemini, IOptions<SelfStudyAiOptions> selfStudy,
    ILogger<GeminiSelfStudyOptionJudge>? logger = null) : ISelfStudyOptionJudge
{
    public async Task<SelfStudyJudgeResult> JudgeAsync(IReadOnlyList<SelfStudyJudgedSentence> sentences,
        CancellationToken cancellationToken = default)
    {
        var model = SelfStudyGemini.Model(selfStudy.Value.JudgeModel, gemini.Value);
        SelfStudyJudgeResult Failed(string code) =>
            new("Failed", model, SelfStudyAiContent.JudgePromptVersion, new Dictionary<string, bool>(), code);
        if (sentences.Count == 0) return new("Succeeded", model, SelfStudyAiContent.JudgePromptVersion, new Dictionary<string, bool>());

        // One more try when the reply cannot be read: the call is cheap next to throwing away five written questions.
        for (var attempt = 0; ; attempt++)
        {
            var reply = await SelfStudyGemini.AskAsync(client, gemini.Value, model, SelfStudyAiContent.JudgeSystemPrompt,
                SelfStudyAiContent.JudgeUserPrompt(sentences), SelfStudyAiContent.JudgeSchema, temperature: 0.0, thinkingBudget: null,
                "judge", logger, cancellationToken);
            if (reply.ErrorCode is { } error) return Failed(error);
            try
            {
                if (SelfStudyAiContent.ReadVerdicts(sentences, reply.Text!) is { } verdicts)
                    return new("Succeeded", model, SelfStudyAiContent.JudgePromptVersion, verdicts);
            }
            catch (JsonException) { }
            if (attempt >= 1) return Failed("CATALOG_AI_INVALID_REVIEW");
        }
    }
}

/// <summary>The one Gemini call both services make, with the retry and error codes the catalog services use.</summary>
internal static class SelfStudyGemini
{
    internal sealed record Reply(string? Text, string? ErrorCode);

    internal static string Model(string? configured, GeminiOptions gemini) =>
        string.IsNullOrWhiteSpace(configured) ? gemini.Model : configured.Trim();

    /// <param name="thinkingBudget">0 turns thinking off; null leaves it to the model.</param>
    internal static async Task<Reply> AskAsync(HttpClient client, GeminiOptions options, string model, string system, string user,
        object schema, double temperature, int? thinkingBudget, string role, ILogger? logger, CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(options.ApiKey)) return new(null, "CATALOG_AI_NOT_CONFIGURED");
        var retries = Math.Clamp(options.TransientRetryCount, 0, 3);
        for (var attempt = 0; ; attempt++)
        {
            using var request = new HttpRequestMessage(HttpMethod.Post,
                $"https://generativelanguage.googleapis.com/v1beta/models/{Uri.EscapeDataString(model)}:generateContent");
            request.Headers.Add("x-goog-api-key", options.ApiKey);
            var config = new Dictionary<string, object>
            {
                ["temperature"] = temperature,
                ["responseMimeType"] = "application/json",
                ["responseSchema"] = schema,
            };
            if (thinkingBudget is { } budget)
                config["thinkingConfig"] = budget == 0 ? GeminiThinking.Off(model) : new { thinkingBudget = budget };
            request.Content = JsonContent.Create(new
            {
                system_instruction = new { parts = new[] { new { text = system } } },
                contents = new[] { new { role = "user", parts = new[] { new { text = user } } } },
                generationConfig = config,
            });

            string code;
            try
            {
                using var response = await client.SendAsync(request, cancellationToken);
                if (response.IsSuccessStatusCode)
                {
                    using var document = await JsonDocument.ParseAsync(await response.Content.ReadAsStreamAsync(cancellationToken),
                        cancellationToken: cancellationToken);
                    var candidate = document.RootElement.GetProperty("candidates")[0];
                    if (candidate.TryGetProperty("finishReason", out var reason) && reason.GetString() != "STOP")
                        return new(null, "CATALOG_AI_INCOMPLETE_OUTPUT");
                    var text = string.Concat(candidate.GetProperty("content").GetProperty("parts").EnumerateArray()
                        .Where(p => p.TryGetProperty("text", out _)).Select(p => p.GetProperty("text").GetString()));
                    return new(text, null);
                }
                code = await GeminiProviderErrors.CodeAsync(response, cancellationToken);
                // Never the key, the prompt or the provider's body.
                logger?.LogWarning("Self-study AI {Role} failed. Model {Model}, HTTP {StatusCode}, code {ErrorCode}",
                    role, model, (int)response.StatusCode, code);
            }
            catch (OperationCanceledException) when (!cancellationToken.IsCancellationRequested) { code = "CATALOG_AI_TIMEOUT"; }
            catch (HttpRequestException) { code = "CATALOG_AI_UNAVAILABLE"; }
            catch (Exception exception) when (exception is JsonException or KeyNotFoundException or InvalidOperationException
                                                  or IndexOutOfRangeException)
            { return new(null, "CATALOG_AI_INVALID_OUTPUT"); }

            if (attempt >= retries || !GeminiProviderErrors.IsTransient(code)) return new(null, code);
            await Task.Delay(TimeSpan.FromMilliseconds(Math.Max(0, options.TransientRetryDelayMilliseconds) * (attempt + 1)), cancellationToken);
        }
    }
}
