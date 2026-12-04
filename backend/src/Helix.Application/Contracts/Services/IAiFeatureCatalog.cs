using Helix.Domain.Enums;

namespace Helix.Application.Contracts.Services;

public enum AiProviderKind
{
    Gemini,
    SelfHosted
}

/// <summary>
/// How one AI feature is set up right now: who runs it, the models it tries in order, and whether it can run at all.
/// Never carries a key.
/// </summary>
public sealed record AiFeatureConfiguration(
    AiFeature Feature,
    AiProviderKind Provider,
    bool Configured,
    IReadOnlyList<string> Models);

/// <summary>Read-only inventory of the AI features and their configuration, for the Admin report.</summary>
public interface IAiFeatureCatalog
{
    /// <summary>All features, in <see cref="AiFeature"/> order.</summary>
    IReadOnlyList<AiFeatureConfiguration> GetAll();

    AiFeatureConfiguration Get(AiFeature feature);
}
