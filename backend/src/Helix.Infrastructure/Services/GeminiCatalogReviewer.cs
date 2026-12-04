using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.QuestionCatalog;
using Helix.Application.Features.QuestionCatalog.DTOs;
using Helix.Domain.Enums;
using Helix.Infrastructure.Options;
using Helix.Infrastructure.Services.AiUsage;
using Microsoft.Extensions.Options;
using Microsoft.Extensions.Logging;

namespace Helix.Infrastructure.Services;

public sealed class GeminiCatalogReviewer(HttpClient client, IOptions<GeminiOptions> options,
    ILogger<GeminiCatalogReviewer>? logger = null,
    IAiUsageTracker? usageTracker = null) : ICatalogAiReviewer
{
    private readonly IAiUsageTracker _usage = usageTracker ?? NullAiUsageTracker.Instance;
    private const string PromptVersion = CatalogAiReviewVersion.Current;
    private const int MaxQuestionsPerBatch = CatalogReviewerContent.MaxQuestionsPerBatch;

    public Task<CatalogAiCheckResult> ReviewAsync(IReadOnlyList<CatalogReviewQuestion> questions,
        CancellationToken cancellationToken = default) =>
        _usage.TrackAsync(AiFeature.CatalogReview, cancellationToken, () => ReviewCoreAsync(questions, cancellationToken),
            result => result.ExecutionStatus != "Succeeded", result => result.ErrorCode);

    private async Task<CatalogAiCheckResult> ReviewCoreAsync(IReadOnlyList<CatalogReviewQuestion> questions,
        CancellationToken cancellationToken)
    {
        var config=options.Value;
        if (string.IsNullOrWhiteSpace(config.ApiKey)) return Failed(config.Model, "CATALOG_AI_NOT_CONFIGURED");
        if (questions.Count == 0) return new("Succeeded", config.Model, PromptVersion, []);
        if (questions.Count <= MaxQuestionsPerBatch)
            return await ReviewBatchAsync(questions, config, cancellationToken);

        return await CatalogReviewerContent.ReviewInBatchesAsync(questions, config.ReviewConcurrency, config.Model, PromptVersion,
            (batch, token) => ReviewBatchAsync(batch, config, token), cancellationToken);
    }

    /// <summary>
    /// An unreadable or cut-off review is asked for once more on the same model; a model that is out of quota, unknown or
    /// overloaded hands the batch to the next fallback model. Without this, one bad answer left a group of questions
    /// "check failed" and the Coordinator had to start the approval again.
    /// </summary>
    private async Task<CatalogAiCheckResult> ReviewBatchAsync(IReadOnlyList<CatalogReviewQuestion> questions,
        GeminiOptions config, CancellationToken cancellationToken)
    {
        CatalogAiCheckResult? last = null;
        foreach (var model in GeminiCatalogQuestionGenerator.GenerationModels(config))
        {
            for (var attempt = 0; attempt < 2; attempt++)
            {
                var result = await ReviewBatchOnceAsync(questions, config, model, cancellationToken);
                if (result.ExecutionStatus == "Succeeded") return result;
                last = result;
                if (result.ErrorCode is "CATALOG_AI_INVALID_REVIEW" or "CATALOG_AI_INCOMPLETE_OUTPUT" && attempt == 0) continue;
                if (result.ErrorCode is not ("CATALOG_AI_INVALID_REVIEW" or "CATALOG_AI_INCOMPLETE_OUTPUT" or "CATALOG_AI_QUOTA_EXHAUSTED"
                    or "CATALOG_AI_RATE_LIMITED" or "CATALOG_AI_UNAVAILABLE" or "CATALOG_AI_MODEL_UNAVAILABLE")) return result;
                break;
            }
        }
        return last!;
    }

    private async Task<CatalogAiCheckResult> ReviewBatchOnceAsync(IReadOnlyList<CatalogReviewQuestion> questions,
        GeminiOptions config, string model, CancellationToken cancellationToken)
    {
        var prompt=CatalogReviewerContent.SolvePrompt(questions);
        try
        {
            using var request=new HttpRequestMessage(HttpMethod.Post,
                $"https://generativelanguage.googleapis.com/v1beta/models/{Uri.EscapeDataString(model)}:generateContent");
            request.Headers.Add("x-goog-api-key",config.ApiKey);
            request.Content=JsonContent.Create(new
            {
                contents=new[]{new{role="user",parts=new[]{new{text=prompt}}}},
                generationConfig=new{temperature=0.0,responseMimeType="application/json"}
            });
            using var response=await client.SendAsync(request,cancellationToken);
            if (!response.IsSuccessStatusCode) return await ProviderFailureAsync(model, response, "solve", cancellationToken);
            using var document=await JsonDocument.ParseAsync(await response.Content.ReadAsStreamAsync(cancellationToken),cancellationToken:cancellationToken);
            if (Incomplete(document.RootElement)) return Failed(model,"CATALOG_AI_INCOMPLETE_OUTPUT");
            var parts=document.RootElement.GetProperty("candidates")[0].GetProperty("content").GetProperty("parts");
            var text=string.Concat(parts.EnumerateArray().Where(p=>p.TryGetProperty("text",out _)).Select(p=>p.GetProperty("text").GetString()));
            var solved=CatalogReviewerContent.EvaluateSolutions(questions,text);
            if (solved is null) return Failed(model,"CATALOG_AI_INVALID_REVIEW");
            var (solutions,findings)=solved.Value;
            // A second pass sees the proposed key/explanation only AFTER the independent solution.
            var critiquePrompt=CatalogReviewerContent.CritiquePrompt(questions,solutions);
            using var critiqueRequest=new HttpRequestMessage(HttpMethod.Post,
                $"https://generativelanguage.googleapis.com/v1beta/models/{Uri.EscapeDataString(model)}:generateContent");
            critiqueRequest.Headers.Add("x-goog-api-key",config.ApiKey);
            critiqueRequest.Content=JsonContent.Create(new{contents=new[]{new{role="user",parts=new[]{new{text=critiquePrompt}}}},generationConfig=new{temperature=0.0,responseMimeType="application/json"}});
            using var critiqueResponse=await client.SendAsync(critiqueRequest,cancellationToken);
            if (!critiqueResponse.IsSuccessStatusCode) return await ProviderFailureAsync(model, critiqueResponse, "critique", cancellationToken);
            using var critiqueRaw=await JsonDocument.ParseAsync(await critiqueResponse.Content.ReadAsStreamAsync(cancellationToken),cancellationToken:cancellationToken);
            if (Incomplete(critiqueRaw.RootElement)) return Failed(model,"CATALOG_AI_INCOMPLETE_OUTPUT");
            var critiqueText=string.Concat(critiqueRaw.RootElement.GetProperty("candidates")[0].GetProperty("content").GetProperty("parts").EnumerateArray().Where(p=>p.TryGetProperty("text",out _)).Select(p=>p.GetProperty("text").GetString()));
            if (!CatalogReviewerContent.AddCritiqueFindings(questions,critiqueText,findings))
                return Failed(model,"CATALOG_AI_INVALID_REVIEW");
            return new("Succeeded",model,PromptVersion,findings);
        }
        catch (OperationCanceledException) when (!cancellationToken.IsCancellationRequested) { return Failed(model,"CATALOG_AI_TIMEOUT"); }
        catch (HttpRequestException) { return Failed(model,"CATALOG_AI_UNAVAILABLE"); }
        catch (Exception exception) when (exception is JsonException or InvalidOperationException or KeyNotFoundException or IndexOutOfRangeException)
        { return Failed(model,"CATALOG_AI_INVALID_REVIEW"); }
    }
    private async Task<CatalogAiCheckResult> ProviderFailureAsync(string model, HttpResponseMessage response, string pass,
        CancellationToken cancellationToken)
    {
        var code = await GeminiProviderErrors.CodeAsync(response, cancellationToken);
        // Never log the key, source document, prompt or provider response body.
        logger?.LogWarning("Catalog AI review failed. Model {Model}, pass {Pass}, HTTP {StatusCode}, code {ErrorCode}",
            model, pass, (int)response.StatusCode, code);
        return Failed(model, code);
    }
    private static CatalogAiCheckResult Failed(string model,string code)=>new("Failed",model,PromptVersion,[],code);
    private static bool Incomplete(JsonElement root) => root.GetProperty("candidates")[0]
        .TryGetProperty("finishReason",out var reason) && reason.GetString()!="STOP";
}
