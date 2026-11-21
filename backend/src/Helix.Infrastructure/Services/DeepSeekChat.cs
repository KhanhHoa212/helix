using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Helix.Infrastructure.Options;

namespace Helix.Infrastructure.Services;

internal enum DeepSeekTask { Extract, Generate, Complete, Review, Feedback, Listening, Practice }

/// <summary>The JSON text the model answered with, or the catalog error code explaining why there is none.</summary>
internal sealed record DeepSeekReply(string? Text, string? ErrorCode);

// One place that knows the DeepSeek wire format. The catalog and placement services build their own prompts and read
// their own results, so they run unchanged on either provider.
internal static class DeepSeekChat
{
    internal const int MaxJsonChars = 2_000_000;
    private const int ReviewOutputCap = 16000;
    // Five short questions with explanations: a reply that needs more than this has run away.
    private const int PracticeOutputCap = 8000;

    internal static bool Thinking(DeepSeekOptions config, DeepSeekTask task) => task switch
    {
        DeepSeekTask.Extract => config.ExtractThinking,
        DeepSeekTask.Generate => config.GenerateThinking,
        DeepSeekTask.Complete => config.CompleteThinking,
        DeepSeekTask.Review => config.ReviewThinking,
        DeepSeekTask.Listening => config.ListeningThinking,
        DeepSeekTask.Practice => config.PracticeThinking,
        _ => config.FeedbackThinking
    };

    internal static double Temperature(DeepSeekTask task) => task switch
    {
        DeepSeekTask.Extract or DeepSeekTask.Review => 0.0,
        DeepSeekTask.Generate => 0.2,
        // Listening questions are written fresh every time a student starts a video; more variety keeps a new try new.
        // The checks and the strict review pass keep the quality.
        // 0.8 was measured to drift into writing whole quizzes in Vietnamese at A2.
        DeepSeekTask.Listening => 0.7,
        // Questions for a student, written fresh each time: the same temperature the Gemini practice sets use.
        DeepSeekTask.Practice => 0.3,
        _ => 0.1
    };

    internal static int MaxTokens(DeepSeekOptions config, DeepSeekTask task)
    {
        var cap = Math.Clamp(config.MaxOutputTokens, 1000, 393216);
        if (task == DeepSeekTask.Practice) return Math.Min(cap, PracticeOutputCap);
        return task is DeepSeekTask.Review or DeepSeekTask.Feedback or DeepSeekTask.Listening ? Math.Min(cap, ReviewOutputCap) : cap;
    }

    // The key travels to this address, so only https is accepted (http only for a local test server).
    internal static Uri? Endpoint(DeepSeekOptions config)
    {
        if (!Uri.TryCreate(config.BaseUrl?.Trim().TrimEnd('/') + "/chat/completions", UriKind.Absolute, out var uri)) return null;
        return uri.Scheme == Uri.UriSchemeHttps || (uri.Scheme == Uri.UriSchemeHttp && uri.IsLoopback) ? uri : null;
    }

    // An optional system message keeps the instructions apart from untrusted data in the user message (a student's
    // essay, for example), so text inside the data is less likely to be read as an instruction.
    internal static Dictionary<string, object?> Body(DeepSeekOptions config, DeepSeekTask task, string prompt, string? system = null)
    {
        var thinking = Thinking(config, task);
        var messages = string.IsNullOrWhiteSpace(system)
            ? new[] { new { role = "user", content = prompt } }
            : new[] { new { role = "system", content = system }, new { role = "user", content = prompt } };
        var body = new Dictionary<string, object?>
        {
            ["model"] = config.Model,
            ["messages"] = messages,
            ["response_format"] = new { type = "json_object" },
            ["max_tokens"] = MaxTokens(config, task),
            ["thinking"] = new { type = thinking ? "enabled" : "disabled" },
            ["stream"] = false
        };
        if (!thinking)
        {
            // The temperature has no effect while the model is thinking.
            body["temperature"] = Temperature(task);
            // "thinking: disabled" is the documented switch, but some OpenAI-compatible gateways ignore it and let the model
            // reason anyway. Measured on one: 3,347 reasoning tokens and 33 s for a ten-question review, against 0 tokens and
            // 7 s once reasoning_effort=none was sent too. DeepSeek documents the two as equivalent, so both are sent.
            if (config.SendReasoningEffortNone) body["reasoning_effort"] = "none";
        }
        return body;
    }

    // Sends the request, repeating it after a transient failure (HTTP 429, 5xx or a dropped connection) with a short,
    // growing wait. The waits and repeated calls stay inside the caller's token, so they never extend its time budget.
    // A timeout or cancellation propagates as OperationCanceledException for the caller to name.
    internal static async Task<DeepSeekReply> SendJsonAsync(
        HttpClient client, DeepSeekOptions config, DeepSeekTask task, string prompt, CancellationToken ct, string? system = null)
    {
        var endpoint = Endpoint(config);
        if (string.IsNullOrWhiteSpace(config.ApiKey) || endpoint is null || string.IsNullOrWhiteSpace(config.Model))
            return new(null, "CATALOG_AI_NOT_CONFIGURED");

        var retries = Math.Clamp(config.TransientRetryCount, 0, 3);
        for (var attempt = 0; ; attempt++)
        {
            string code;
            try
            {
                using var request = new HttpRequestMessage(HttpMethod.Post, endpoint);
                request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", config.ApiKey);
                request.Content = JsonContent.Create(Body(config, task, prompt, system));
                using var response = await client.SendAsync(request, ct);
                if (response.IsSuccessStatusCode) return await ReadAsync(response, ct);
                code = await DeepSeekProviderErrors.CodeAsync(response, ct);
            }
            catch (HttpRequestException) { code = "CATALOG_AI_UNAVAILABLE"; }

            if (attempt >= retries || !GeminiProviderErrors.IsTransient(code)) return new(null, code);
            await Task.Delay(TimeSpan.FromMilliseconds(Math.Max(0, config.TransientRetryDelayMilliseconds) * (attempt + 1)), ct);
        }
    }

    private static async Task<DeepSeekReply> ReadAsync(HttpResponseMessage response, CancellationToken ct)
    {
        try
        {
            using var document = await JsonDocument.ParseAsync(await response.Content.ReadAsStreamAsync(ct), cancellationToken: ct);
            if (!document.RootElement.TryGetProperty("choices", out var choices) ||
                choices.ValueKind != JsonValueKind.Array || choices.GetArrayLength() == 0)
                return new(null, "CATALOG_AI_INVALID_OUTPUT");
            var choice = choices[0];
            // "length" means the answer was cut off (reasoning tokens count too); anything but a normal stop is unusable.
            if (choice.TryGetProperty("finish_reason", out var reason) && reason.ValueKind == JsonValueKind.String &&
                reason.GetString() != "stop")
                return new(null, "CATALOG_AI_INCOMPLETE_OUTPUT");
            if (!choice.TryGetProperty("message", out var message) ||
                !message.TryGetProperty("content", out var content) || content.ValueKind != JsonValueKind.String)
                return new(null, "CATALOG_AI_INVALID_OUTPUT");
            var text = content.GetString();
            return string.IsNullOrWhiteSpace(text) || text.Length > MaxJsonChars
                ? new(null, "CATALOG_AI_INVALID_OUTPUT")
                : new(text, null);
        }
        catch (JsonException) { return new(null, "CATALOG_AI_INVALID_OUTPUT"); }
    }
}

internal static class DeepSeekProviderErrors
{
    // Mirrors GeminiProviderErrors so the Coordinator sees the same messages whichever provider answered. Never log or
    // return the response body: it can echo the request.
    internal static async Task<string> CodeAsync(HttpResponseMessage response, CancellationToken ct)
    {
        switch (response.StatusCode)
        {
            case HttpStatusCode.Unauthorized or HttpStatusCode.Forbidden: return "CATALOG_AI_ACCESS_DENIED";
            // DeepSeek reports an empty prepaid balance as 402 "Insufficient Balance". It does not refresh on its own, so it has its
            // own code instead of the daily-quota message.
            case HttpStatusCode.PaymentRequired: return "CATALOG_AI_BALANCE_EXHAUSTED";
            case HttpStatusCode.TooManyRequests: return "CATALOG_AI_RATE_LIMITED";
            case HttpStatusCode.NotFound: return "CATALOG_AI_MODEL_UNAVAILABLE";
            case HttpStatusCode.BadRequest or HttpStatusCode.UnprocessableEntity:
                return await UnknownModelAsync(response, ct) ? "CATALOG_AI_MODEL_UNAVAILABLE" : "CATALOG_AI_REQUEST_FAILED";
            default:
                return (int)response.StatusCode >= 500 ? "CATALOG_AI_UNAVAILABLE" : "CATALOG_AI_REQUEST_FAILED";
        }
    }

    // A misspelled model id comes back as a 400 whose message says the model does not exist.
    private static async Task<bool> UnknownModelAsync(HttpResponseMessage response, CancellationToken ct)
    {
        try
        {
            var text = await response.Content.ReadAsStringAsync(ct);
            if (text.Length > 20000) text = text[..20000];
            return text.Contains("model", StringComparison.OrdinalIgnoreCase) &&
                (text.Contains("not exist", StringComparison.OrdinalIgnoreCase) ||
                 text.Contains("not found", StringComparison.OrdinalIgnoreCase) ||
                 text.Contains("not supported", StringComparison.OrdinalIgnoreCase));
        }
        catch (Exception exception) when (exception is not OperationCanceledException) { return false; }
    }
}
