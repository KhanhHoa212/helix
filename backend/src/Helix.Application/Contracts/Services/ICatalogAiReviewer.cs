using Helix.Application.Features.QuestionCatalog.DTOs;

namespace Helix.Application.Contracts.Services;

public sealed record CatalogReviewOption(string OptionKey, string Content);
public sealed record CatalogReviewQuestion(long Id, string Prompt, string Skill, string? TargetCefr,
    IReadOnlyList<CatalogReviewOption> Options, IReadOnlyList<string> CorrectKeys,
    string Explanation, string? SourceText);

// Reviewer prompt v6 compares quotations tolerantly; checks recorded under older prompts are not reused for that finding.
public static class CatalogAiReviewVersion
{
    public const string Current = "catalog-blind-explanation-classification-v6";
}

public interface ICatalogAiReviewer
{
    Task<CatalogAiCheckResult> ReviewAsync(IReadOnlyList<CatalogReviewQuestion> questions,
        CancellationToken cancellationToken = default);
}
