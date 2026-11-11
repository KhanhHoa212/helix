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
public sealed record CatalogGeneratedProposal(string Id, string EntryKind, CatalogQuestionInput? Question,
    CatalogSetInput? Set, IReadOnlyList<CatalogGeneratedReference> References, IReadOnlyList<string> Warnings, string? AnswerEvidenceQuote = null);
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
