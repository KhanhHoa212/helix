using System.Net;

namespace Helix.Infrastructure.Services;

/// <summary>
/// Maps a failed provider response to a stable error code. A 429 is split by the provider's own quota identifier, so the
/// user learns whether to wait a minute or until the daily quota resets. The body is only inspected, never logged.
/// </summary>
internal static class GeminiProviderErrors
{
    internal static async Task<string> CodeAsync(HttpResponseMessage response, CancellationToken cancellationToken)
    {
        var status = response.StatusCode;
        if (status == HttpStatusCode.TooManyRequests)
            return (await ReadBodyAsync(response, cancellationToken)).Contains("PerDay", StringComparison.Ordinal)
                ? "CATALOG_AI_QUOTA_EXHAUSTED" : "CATALOG_AI_RATE_LIMITED";
        return status switch
        {
            // A prepaid account with no credit left (Gemini prepay, and DeepSeek through the temporary bridge). Only a top-up helps,
            // so it is never repeated and no fallback model is tried: the balance is the account's, not the model's.
            HttpStatusCode.PaymentRequired => "CATALOG_AI_BALANCE_EXHAUSTED",
            HttpStatusCode.Unauthorized or HttpStatusCode.Forbidden => "CATALOG_AI_ACCESS_DENIED",
            HttpStatusCode.NotFound => "CATALOG_AI_MODEL_UNAVAILABLE",
            _ when (int)status >= 500 => "CATALOG_AI_UNAVAILABLE",
            _ => "CATALOG_AI_REQUEST_FAILED"
        };
    }

    // Worth repeating shortly: the provider is overloaded or the per-minute limit was hit. Daily quota, denied access
    // and malformed requests would only fail again.
    internal static bool IsTransient(string code) => code is "CATALOG_AI_UNAVAILABLE" or "CATALOG_AI_RATE_LIMITED";

    private static async Task<string> ReadBodyAsync(HttpResponseMessage response, CancellationToken cancellationToken)
    {
        try
        {
            var text = await response.Content.ReadAsStringAsync(cancellationToken);
            return text.Length > 20000 ? text[..20000] : text;
        }
        catch (Exception exception) when (exception is not OperationCanceledException) { return ""; }
    }
}
