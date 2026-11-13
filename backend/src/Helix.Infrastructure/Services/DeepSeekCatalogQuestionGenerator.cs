using System.Text.Json;
using Helix.Application.Contracts.Services;
using Helix.Infrastructure.Options;
using Microsoft.Extensions.Options;

namespace Helix.Infrastructure.Services;

public sealed class DeepSeekCatalogQuestionGenerator(HttpClient client, IOptions<DeepSeekOptions> options) : ICatalogQuestionGenerator
{
    public async Task<CatalogGenerationResult> GenerateAsync(CatalogGenerationRequest r, CancellationToken ct)
    {
        var config = options.Value;
        CatalogGenerationResult Failed(string code) => new(config.Model, CatalogGeneratorContent.Version, [], true, code);
        if (string.IsNullOrWhiteSpace(config.ApiKey)) return Failed("CATALOG_AI_NOT_CONFIGURED");
        try
        {
            var task = r.Mode == "ExtractQuestions" ? DeepSeekTask.Extract : DeepSeekTask.Generate;
            var reply = await DeepSeekChat.SendJsonAsync(client, config, task, CatalogGeneratorContent.BuildPrompt(r), ct);
            if (reply.ErrorCode is not null) return Failed(reply.ErrorCode);
            var parsed = CatalogGeneratorContent.ParseProposals(reply.Text!);
            return parsed is null
                ? Failed("CATALOG_AI_INVALID_OUTPUT")
                : new(config.Model, CatalogGeneratorContent.Version, parsed.Proposals, parsed.Partial);
        }
        // A dedicated code: the generic timeout message describes the quality check and wrongly promises a saved draft.
        catch (OperationCanceledException) when (!ct.IsCancellationRequested) { return Failed("CATALOG_AI_GENERATION_TIMEOUT"); }
        catch (Exception e) when (e is JsonException or InvalidOperationException or KeyNotFoundException or IndexOutOfRangeException)
        { return Failed("CATALOG_AI_INVALID_OUTPUT"); }
    }
}
