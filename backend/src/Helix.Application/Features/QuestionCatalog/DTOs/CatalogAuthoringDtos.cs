using Helix.Domain.Enums;

namespace Helix.Application.Features.QuestionCatalog.DTOs;

public sealed record CatalogOptionInput(string OptionKey, string Content, int DisplayOrder, bool IsCorrect);
public sealed record CatalogExplanation(string Rationale, string? EvidenceQuote = null, string? CommonMistakeNote = null);
public sealed record CatalogQuestionInput
{
    public long? Id { get; init; }
    public long? SupersedesVersionId { get; init; }
    public DateTimeOffset? ExpectedUpdatedAt { get; init; }
    public BankType BankType { get; init; }
    public int SkillAreaId { get; init; }
    public string SkillCode { get; init; } = "";
    public QuestionType Type { get; init; }
    public string Prompt { get; init; } = "";
    public decimal MaxPoints { get; init; } = 1;
    public string? TargetCefr { get; init; }
    public string? DetailLabel { get; init; }
    public CatalogOptionInput[] Options { get; init; } = [];
    public CatalogExplanation Explanation { get; init; } = new("");
    public string OriginKind { get; init; } = "Manual";
    public long? ContentJobId { get; init; }
    public long? SourceSegmentId { get; init; }
}

public sealed record CatalogStimulusInput(string Kind, string Title, string? Text,
    string? AudioStorageKey, string? Transcript, decimal? DurationSeconds, int AllowedPlays)
{
    public const decimal MaximumDurationSeconds = int.MaxValue / 1000m;
}

public sealed record CatalogSetInput
{
    public long? Id { get; init; }
    public long? SupersedesVersionId { get; init; }
    public DateTimeOffset? ExpectedUpdatedAt { get; init; }
    public BankType BankType { get; init; }
    public string Title { get; init; } = "";
    public string SkillCode { get; init; } = "Reading";
    public int SkillAreaId { get; init; }
    public CatalogStimulusInput Stimulus { get; init; } = new("Reading", "", null, null, null, null, 0);
    public CatalogQuestionInput[] Questions { get; init; } = [];
    public string OriginKind { get; init; } = "Manual";
    public long? ContentJobId { get; init; }
}

public sealed record CatalogOptionDto(long Id, string OptionKey, string Content, int DisplayOrder, bool IsCorrect);
public sealed record CatalogIssueDto(string Code, string Severity, string Field, string I18nKey,
    IReadOnlyDictionary<string, object>? Params = null);
public sealed record CatalogSkillDto(int SkillAreaId, string SkillCode, string SkillName,
    string ItemFormat);
public sealed record CatalogLookupDto(IReadOnlyList<CatalogSkillDto> Skills);

/// <param name="TopicCode">The label's learning topic (<see cref="LearningCompanion.LearningTopics"/>). A code ending in ".other" means the
/// topic table does not know the label yet; null for a skill without topics.</param>
public sealed record CatalogDetailLabelCountDto(string Label, int Count, string? TopicCode = null);
public sealed class CatalogQuestionDto
{
    public long Id { get; init; }
    public long QuestionId { get; init; }
    public long BankId { get; init; }
    public BankType BankType { get; init; }
    public int VersionNumber { get; init; }
    public long? SupersedesVersionId { get; init; }
    public int SkillAreaId { get; init; }
    public string SkillCode { get; init; } = "";
    public QuestionType Type { get; init; }
    public string Prompt { get; init; } = "";
    public decimal MaxPoints { get; init; }
    public string? TargetCefr { get; init; }
    public string ReviewStatus { get; init; } = "Draft";
    public string EligibilityStatus { get; init; } = "Unvalidated";
    public string OriginKind { get; init; } = "Manual";
    public long? ContentJobId { get; init; }
    public string? SourceDocumentName { get; init; }
    public string? SourceSegmentSnippet { get; init; }
    public long? SourceSegmentId { get; init; }
    public string? DetailLabel { get; init; }
    public CatalogOptionDto[] Options { get; init; } = [];
    public CatalogExplanation Explanation { get; init; } = new("");
    public string? ContentHash { get; init; }
    public DateTimeOffset? SealedAt { get; init; }
    public long CreatedByUserId { get; init; }
    public string CreatedByName { get; init; } = "";
    public long? ReviewedByUserId { get; init; }
    public string? ReviewedByName { get; init; }
    public string? ReviewNotes { get; init; }
    public DateTimeOffset UpdatedAt { get; init; }
    public CatalogIssueDto[] LinterIssues { get; init; } = [];
    public DateTimeOffset? DeletedAt { get; init; }
    /// <summary>Written by the AI for self-study, not by a coordinator. Its creator column holds the student who caused it, which
    /// is not shown: the screen says "made by the system".</summary>
    public bool SelfStudyGenerated { get; init; }
    /// <summary>Reports students sent from self-study that nobody has closed yet, newest first.</summary>
    public CatalogStudentReportDto[] StudentReports { get; init; } = [];
}

/// <summary>A student's report of a question, without who sent it.</summary>
public sealed record CatalogStudentReportDto(long Id, string Reason, string? Note, DateTimeOffset CreatedAt);

public sealed record CatalogStimulusDto(long Id, long StimulusId, int VersionNumber, string Kind,
    string Title, string? Text, int? WordCount, string? AudioUrl, string? AudioStorageKey,
    string? Transcript, decimal? DurationSeconds, int AllowedPlays, string? TargetCefr,
    string ReviewStatus, string? SourceSegmentRef);

public sealed class CatalogSetDto
{
    public long Id { get; init; }
    public long QuestionSetId { get; init; }
    public long BankId { get; init; }
    public BankType BankType { get; init; }
    public int VersionNumber { get; init; }
    public long? SupersedesVersionId { get; init; }
    public string Title { get; init; } = "";
    public int SkillAreaId { get; init; }
    public string SkillCode { get; init; } = "";
    public string? TargetCefr { get; init; }
    public string ReviewStatus { get; init; } = "Draft";
    public string EligibilityStatus { get; init; } = "Unvalidated";
    public string OriginKind { get; init; } = "Manual";
    public long? ContentJobId { get; init; }
    public string? SourceDocumentName { get; init; }
    public string? SourceSegmentSnippet { get; init; }
    public CatalogStimulusDto Stimulus { get; init; } = null!;
    public CatalogQuestionDto[] Questions { get; init; } = [];
    public string? ContentHash { get; init; }
    public DateTimeOffset? SealedAt { get; init; }
    public long CreatedByUserId { get; init; }
    public string CreatedByName { get; init; } = "";
    public long? ReviewedByUserId { get; init; }
    public string? ReviewedByName { get; init; }
    public string? ReviewNotes { get; init; }
    public DateTimeOffset UpdatedAt { get; init; }
    public CatalogIssueDto[] LinterIssues { get; init; } = [];
    public DateTimeOffset? DeletedAt { get; init; }
}

public sealed record CatalogEntryDto(string EntryKind, string Id, CatalogQuestionDto? Item = null,
    CatalogSetDto? Set = null);
public sealed record CatalogMutationResult(string EntryId, long VersionId, DateTimeOffset UpdatedAt);
public sealed record CatalogDuplicateDto(long QuestionVersionId, BankType BankType, string Prompt,
    string MatchKind, bool HasPracticeExposure);
public sealed record CatalogQualityFinding(string Code, string Severity, string Message,
    string? Evidence = null, string? Field = null);
public sealed record CatalogAiCheckResult(string ExecutionStatus, string Model, string PromptVersion,
    IReadOnlyList<CatalogQualityFinding> Findings, string? ErrorCode = null);
