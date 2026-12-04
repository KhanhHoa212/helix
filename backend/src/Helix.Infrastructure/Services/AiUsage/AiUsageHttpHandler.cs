using System.Text.Json;
using Helix.Application.Contracts.Services;
using Helix.Domain.Enums;
using Microsoft.Extensions.Logging;

namespace Helix.Infrastructure.Services.AiUsage;

/// <summary>
/// Reports every provider request of an AI client to the current <see cref="AiUsageScope"/>: the model (from the URL),
/// the status, and, for non-streaming Gemini responses, the token usage. Bodies are only inspected, never stored or
/// logged. With no scope, a client that has a <paramref name="defaultFeature"/> records a one-request event itself; a
/// client without one only logs a warning, so nothing is attributed to the wrong feature.
/// </summary>
public sealed class AiUsageHttpHandler(
    AiFeature? defaultFeature, bool readGeminiUsage, AiUsageQueue queue, ICurrentUserService currentUser,
    IDateTimeService clock, ILogger<AiUsageHttpHandler> logger) : DelegatingHandler
{
    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        var scope = AiUsageScope.Current;
        AiUsageScope? own = null;
        if (scope is null)
        {
            if (defaultFeature is null)
            {
                logger.LogWarning("AI request without usage scope to {Host}; it is not recorded.", request.RequestUri?.Host);
                return await base.SendAsync(request, cancellationToken);
            }

            long? userId = long.TryParse(currentUser.UserId, out var id) ? id : null;
            own = scope = new AiUsageScope(defaultFeature.Value, userId, cancellationToken, queue, () => clock.UtcNow, publish: false);
        }

        try
        {
            var model = ModelFrom(request.RequestUri);
            scope.RequestStarted(model);

            HttpResponseMessage response;
            try
            {
                response = await base.SendAsync(request, cancellationToken);
            }
            catch (OperationCanceledException exception)
            {
                scope.RecordRequest(model, null, AiRequestFailure.Canceled, false);
                own?.Failed(exception);
                throw;
            }
            catch (Exception exception)
            {
                scope.RecordRequest(model, null, AiRequestFailure.Network, false);
                own?.Failed(exception);
                throw;
            }

            try
            {
                var status = (int)response.StatusCode;
                if (response.IsSuccessStatusCode)
                {
                    scope.RecordRequest(model, status, AiRequestFailure.None, false);
                    if (readGeminiUsage && IsNonStreamingGenerate(request.RequestUri))
                        await ReadTokensAsync(response, scope, cancellationToken);
                    own?.Succeeded();
                }
                else
                {
                    var daily = status == 429 && readGeminiUsage && await ReadsPerDayAsync(response, cancellationToken);
                    scope.RecordRequest(model, status, AiRequestFailure.HttpStatus, daily);
                    own?.Failed();
                }
            }
            catch
            {
                // The caller never receives this response (cancelled while reading it), so release its connection here.
                response.Dispose();
                throw;
            }

            return response;
        }
        finally
        {
            own?.Dispose();
        }
    }

    /// <summary>The path segment after <c>models/</c> up to <c>:</c>, or null (self-hosted clients).</summary>
    internal static string? ModelFrom(Uri? uri)
    {
        var path = uri?.AbsolutePath;
        if (path is null) return null;
        var start = path.IndexOf("models/", StringComparison.Ordinal);
        if (start < 0) return null;
        start += "models/".Length;
        var end = path.IndexOf(':', start);
        var model = end < 0 ? path[start..] : path[start..end];
        return model.Length == 0 ? null : model;
    }

    private static bool IsNonStreamingGenerate(Uri? uri) =>
        uri?.AbsolutePath.Contains(":generateContent", StringComparison.Ordinal) == true;

    private async Task ReadTokensAsync(HttpResponseMessage response, AiUsageScope scope, CancellationToken cancellationToken)
    {
        try
        {
            // Buffered, so the service can still read the same body afterwards.
            await response.Content.LoadIntoBufferAsync(cancellationToken);
            var text = await response.Content.ReadAsStringAsync(cancellationToken);
            using var document = JsonDocument.Parse(text);
            if (document.RootElement.ValueKind != JsonValueKind.Object ||
                !document.RootElement.TryGetProperty("usageMetadata", out var usage) ||
                usage.ValueKind != JsonValueKind.Object) return;
            scope.AddTokens(Int(usage, "promptTokenCount"), Int(usage, "candidatesTokenCount"), Int(usage, "thoughtsTokenCount"));
        }
        catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
        {
            throw;
        }
        catch (Exception exception)
        {
            // Unreadable usage never fails the request: the operation just has no token counts. Type only, never the body.
            logger.LogDebug("Could not read AI usage metadata ({ErrorType}); the operation has no token counts.", exception.GetType().Name);
        }
    }

    private static int? Int(JsonElement element, string name) =>
        element.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.Number && value.TryGetInt32(out var n)
            ? n : null;

    private async Task<bool> ReadsPerDayAsync(HttpResponseMessage response, CancellationToken cancellationToken)
    {
        try
        {
            await response.Content.LoadIntoBufferAsync(cancellationToken);
            var text = await response.Content.ReadAsStringAsync(cancellationToken);
            return text.Contains("PerDay", StringComparison.Ordinal);
        }
        catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
        {
            throw;
        }
        catch (Exception exception)
        {
            logger.LogDebug("Could not read the AI quota response ({ErrorType}); treating it as not daily.", exception.GetType().Name);
            return false;
        }
    }
}
