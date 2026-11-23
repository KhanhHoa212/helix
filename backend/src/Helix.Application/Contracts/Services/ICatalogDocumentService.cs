using Helix.Application.Features.QuestionCatalog.DTOs;

namespace Helix.Application.Contracts.Services;

public sealed record CatalogExtractedSegment(int? PageNumber, string Location, string Text);
public sealed record CatalogDocumentText(string MediaType, IReadOnlyList<CatalogExtractedSegment> Segments,
    IReadOnlyList<string> Warnings);
public interface ICatalogDocumentReader
{
    CatalogDocumentText Read(byte[] content, string fileName, CancellationToken ct);
}

// Document intake has its own 20 MB bound. Ordinary uploads retain the existing storage policy.
public interface ICatalogDocumentStorage
{
    Task<string> UploadDocumentAtKeyAsync(Stream stream,string name,string mediaType,string key,CancellationToken ct);
}

public sealed record CatalogGenerationSource(long SegmentId, long DocumentId, string Location, string Text);
public sealed record CatalogGeneratedReference(long SegmentId, string Quote);
public sealed record CatalogCompletionNote(
    int QuestionIndex,
    string[] FilledFields,
    bool SourceKeyDisagrees,
    string[]? AiAnswerKeys = null,
    string? Rationale = null);
public sealed record CatalogGeneratedProposal(string Id, string EntryKind, CatalogQuestionInput? Question,
    CatalogSetInput? Set, IReadOnlyList<CatalogGeneratedReference> References, IReadOnlyList<string> Warnings, string? AnswerEvidenceQuote = null,
    IReadOnlyList<CatalogCompletionNote>? Completion = null);
// Count is the target number of QUESTIONS (a reading/listening set counts as the questions it contains).
// AlreadyProposed carries short stems of questions accepted earlier in the same run, so follow-up calls do not repeat them.
public sealed record CatalogGenerationRequest(string Mode, string[] Skills, string[] Levels, int Count,
    string Instruction, CatalogLookupDto Lookups, IReadOnlyList<CatalogGenerationSource> Sources, bool AutoClassify = false,
    IReadOnlyList<string>? AlreadyProposed = null,
    IReadOnlyDictionary<string, IReadOnlyList<string>>? ExistingLabels = null);
public sealed record CatalogGenerationResult(string Model, string PromptVersion,
    IReadOnlyList<CatalogGeneratedProposal> Proposals, bool Partial, string? ErrorCode = null);
public interface ICatalogQuestionGenerator
{
    Task<CatalogGenerationResult> GenerateAsync(CatalogGenerationRequest request, CancellationToken ct);
}

public sealed record CatalogCompletionQuestionNeeds(bool Answer, bool Explanation, bool Cefr);
public sealed record CatalogCompletionQuestionInput(
    string ItemKey,
    string Skill,
    string QuestionType,
    string Stem,
    IReadOnlyList<CatalogOptionInput> Options,
    string[]? SourceAnswerKeys,
    string? StimulusText,
    CatalogCompletionQuestionNeeds Needs);
public sealed record CatalogCompletionRequest(
    long DocumentId,
    IReadOnlyList<CatalogGenerationSource> Sources,
    IReadOnlyList<CatalogCompletionQuestionInput> Items);
public sealed record CatalogCompletionItemResult(
    string ItemKey,
    string[] IndependentAnswerKeys,
    bool Confident,
    string ExplanationVi,
    string? SuggestedCefr,
    string Rationale);
public sealed record CatalogCompletionResult(
    string Model,
    string PromptVersion,
    IReadOnlyList<CatalogCompletionItemResult> Items,
    string? ErrorCode = null);
public interface ICatalogQuestionCompleter
{
    Task<CatalogCompletionResult> CompleteAsync(CatalogCompletionRequest request, CancellationToken ct);
}
