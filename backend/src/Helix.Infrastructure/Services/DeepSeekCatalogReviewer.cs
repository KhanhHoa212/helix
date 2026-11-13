using System.Text.Json;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.QuestionCatalog.DTOs;
using Helix.Infrastructure.Options;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace Helix.Infrastructure.Services;

public sealed class DeepSeekCatalogReviewer(HttpClient client, IOptions<DeepSeekOptions> options,
    ILogger<DeepSeekCatalogReviewer>? logger = null) : ICatalogAiReviewer
{
    private const string PromptVersion = CatalogAiReviewVersion.Current;

    public async Task<CatalogAiCheckResult> ReviewAsync(IReadOnlyList<CatalogReviewQuestion> questions,
        CancellationToken cancellationToken = default)
    {
        var config = options.Value;
        if (string.IsNullOrWhiteSpace(config.ApiKey)) return Failed(config.Model, "CATALOG_AI_NOT_CONFIGURED");
        if (questions.Count == 0) return new("Succeeded", config.Model, PromptVersion, []);
        if (questions.Count <= CatalogReviewerContent.MaxQuestionsPerBatch)
            return await ReviewBatchAsync(questions, config, cancellationToken);

        return await CatalogReviewerContent.ReviewInBatchesAsync(questions, config.ReviewConcurrency, config.Model, PromptVersion,
            (batch, token) => ReviewBatchAsync(batch, config, token), cancellationToken);
    }

    private async Task<CatalogAiCheckResult> ReviewBatchAsync(IReadOnlyList<CatalogReviewQuestion> questions,
        DeepSeekOptions config, CancellationToken ct)
    {
        try
        {
            var solve = await DeepSeekChat.SendJsonAsync(client, config, DeepSeekTask.Review, CatalogReviewerContent.SolvePrompt(questions), ct);
            if (solve.ErrorCode is not null) return ProviderFailure(config.Model, "solve", solve.ErrorCode);
            var solved = CatalogReviewerContent.EvaluateSolutions(questions, solve.Text!);
            if (solved is null) return Failed(config.Model, "CATALOG_AI_INVALID_REVIEW");
            var (solutions, findings) = solved.Value;

            // A second pass sees the proposed key/explanation only AFTER the independent solution.
            var critique = await DeepSeekChat.SendJsonAsync(
                client, config, DeepSeekTask.Review, CatalogReviewerContent.CritiquePrompt(questions, solutions), ct);
            if (critique.ErrorCode is not null) return ProviderFailure(config.Model, "critique", critique.ErrorCode);
            if (!CatalogReviewerContent.AddCritiqueFindings(questions, critique.Text!, findings))
                return Failed(config.Model, "CATALOG_AI_INVALID_REVIEW");
            return new("Succeeded", config.Model, PromptVersion, findings);
        }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested) { return Failed(config.Model, "CATALOG_AI_TIMEOUT"); }
        catch (Exception exception) when (exception is JsonException or InvalidOperationException or KeyNotFoundException or IndexOutOfRangeException)
        { return Failed(config.Model, "CATALOG_AI_INVALID_REVIEW"); }
    }

    private CatalogAiCheckResult ProviderFailure(string model, string pass, string code)
    {
        // The reviewer reports an unreadable answer as an invalid review, as it does on the other provider.
        if (code == "CATALOG_AI_INVALID_OUTPUT") code = "CATALOG_AI_INVALID_REVIEW";
        // Never log the key, source document, prompt or provider response body.
        logger?.LogWarning("Catalog AI review failed. Model {Model}, pass {Pass}, code {ErrorCode}", model, pass, code);
        return Failed(model, code);
    }

    private static CatalogAiCheckResult Failed(string model, string code) => new("Failed", model, PromptVersion, [], code);
}
