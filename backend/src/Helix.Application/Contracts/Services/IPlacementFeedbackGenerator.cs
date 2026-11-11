using Helix.Application.Features.AdaptivePlacement;

namespace Helix.Application.Contracts.Services;

public sealed record PlacementFeedbackGeneration(string Model, PlacementFeedbackContent? Content, string? ErrorCode);
public interface IPlacementFeedbackGenerator
{
    Task<PlacementFeedbackGeneration> GenerateAsync(AdaptivePlacementResult result,
        IReadOnlyList<PlacementReviewItem> questions, string language, CancellationToken cancellationToken);
}
