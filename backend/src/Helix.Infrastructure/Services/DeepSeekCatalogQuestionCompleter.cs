using System.Text.Json;
using Helix.Application.Contracts.Services;
using Helix.Infrastructure.Options;
using Microsoft.Extensions.Options;

namespace Helix.Infrastructure.Services;

public sealed class DeepSeekCatalogQuestionCompleter(HttpClient client, IOptions<DeepSeekOptions> options) : ICatalogQuestionCompleter
{
    public async Task<CatalogCompletionResult> CompleteAsync(CatalogCompletionRequest request, CancellationToken ct)
    {
        var config = options.Value;
        CatalogCompletionResult Failed(string code) => new(config.Model, CatalogCompleterContent.Version, [], code);
        if (request.Items.Count == 0) return new(config.Model, CatalogCompleterContent.Version, []);
        if (string.IsNullOrWhiteSpace(config.ApiKey)) return Failed("CATALOG_AI_NOT_CONFIGURED");
        try
        {
            var reply = await DeepSeekChat.SendJsonAsync(
                client, config, DeepSeekTask.Complete, CatalogCompleterContent.BuildPrompt(request), ct);
            if (reply.ErrorCode is not null) return Failed(reply.ErrorCode);
            var items = CatalogCompleterContent.ParseItems(reply.Text!);
            return items is null
                ? Failed("CATALOG_AI_INVALID_OUTPUT")
                : new CatalogCompletionResult(config.Model, CatalogCompleterContent.Version, items);
        }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested) { return Failed("CATALOG_AI_GENERATION_TIMEOUT"); }
        catch (Exception e) when (e is JsonException or InvalidOperationException or KeyNotFoundException or IndexOutOfRangeException)
        {
            return Failed("CATALOG_AI_INVALID_OUTPUT");
        }
    }
}
