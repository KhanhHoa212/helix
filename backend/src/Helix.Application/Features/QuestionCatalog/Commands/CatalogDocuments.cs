using System.Diagnostics;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Text.RegularExpressions;
using FluentValidation;
using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Responses;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.QuestionCatalog.DTOs;
using Helix.Application.Features.QuestionCatalog.Queries;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.QuestionCatalog.Commands;

public sealed record CatalogDocumentSegmentDto(long Id, int? PageNumber, string Location, string Text);
public sealed record CatalogDocumentDto(long Id, string Name, long Size, string ExtractionStatus,
    string[] Warnings, IReadOnlyList<CatalogDocumentSegmentDto> Segments);
public sealed record CatalogDocumentSettings(string Mode, long[] DocumentIds, string[] Skills, string[] Levels,
    int Count, string Instruction, bool AcknowledgePartialSources, string IdempotencyKey, bool AutoClassify = false);
public sealed record CatalogStoredProposal(CatalogGeneratedProposal Proposal, string? SavedEntryId = null,
    string? SavedPayloadFingerprint = null, bool Discarded = false);
// The last four members are diagnostics: how many AI requests ran, how many proposals came back, and why some were dropped.
public sealed record CatalogDocumentManifest(string Model, string PromptVersion, bool Partial,
    IReadOnlyList<CatalogStoredProposal> Proposals, int ProcessedSegments = 0, int TotalSegments = 0, int CompletedBatches = 0,
    int AiCalls = 0, int GeneratedProposals = 0, int RejectedProposals = 0, IReadOnlyDictionary<string, int>? RejectionReasons = null,
    bool LimitedByCount = false, string CompletionStatus = "NotNeeded")
{
    public bool HasMoreSources => ProcessedSegments < TotalSegments;
    internal CatalogDocumentManifest WithDefaults() =>
        CompletionStatus is null ? this with { CompletionStatus = "NotNeeded" } : this;
}
public sealed record CatalogDocumentJobDto(long Id, BankType BankType, string Status, string? ErrorCode,
    DateTimeOffset? LeaseUntil, CatalogDocumentSettings Settings, IReadOnlyList<CatalogDocumentDto> Sources,
    CatalogDocumentManifest Manifest, DateTimeOffset UpdatedAt);
public sealed record UploadCatalogDocumentCommand(BankType BankType, Stream Content, string FileName, long Length) : IRequest<CatalogDocumentDto>;
public sealed record StartCatalogDocumentJobCommand(BankType BankType, CatalogDocumentSettings Settings) : IRequest<CatalogDocumentJobDto>;
public sealed record GetCatalogDocumentJobQuery(BankType BankType, long JobId) : IRequest<CatalogDocumentJobDto>;
public sealed record RunCatalogDocumentJobCommand(BankType BankType, long JobId, int? ExpectedCompletedBatches = null) : IRequest<CatalogDocumentJobDto>;
public sealed record CompleteCatalogDocumentJobCommand(BankType BankType, long JobId) : IRequest<CatalogDocumentJobDto>;
public sealed record CancelCatalogDocumentJobCommand(BankType BankType, long JobId) : IRequest;
public sealed record SaveCatalogDocumentProposalCommand(BankType BankType, long JobId, string ProposalId,
    CatalogQuestionInput? Question, CatalogSetInput? Set) : IRequest<CatalogEntryDto>;
public sealed record CatalogProposalSaveItem(string ProposalId, CatalogQuestionInput? Question, CatalogSetInput? Set);
public sealed record CatalogProposalSaveResult(string ProposalId, CatalogEntryDto Entry);
public sealed record SaveCatalogDocumentProposalsBatchCommand(BankType BankType, long JobId,
    IReadOnlyList<CatalogProposalSaveItem> Items) : IRequest<IReadOnlyList<CatalogProposalSaveResult>>;
public sealed record DiscardCatalogDocumentProposalCommand(BankType BankType, long JobId, string ProposalId) : IRequest;

public sealed class StartCatalogDocumentJobValidator : AbstractValidator<StartCatalogDocumentJobCommand>
{
    public StartCatalogDocumentJobValidator()
    {
        RuleFor(x=>x.Settings).NotNull();
        When(x=>x.Settings is not null,()=>
        {
        RuleFor(x => x.Settings.Mode).Must(x => x is "ExtractQuestions" or "GenerateQuestions");
        RuleFor(x => x.Settings.DocumentIds).Cascade(CascadeMode.Stop).NotNull().Must(x => x.Length is >= 1 and <= 5 && x.All(id => id > 0) && x.Distinct().Count() == x.Length);
        RuleFor(x => x.Settings.Skills).Cascade(CascadeMode.Stop).NotNull().Must((r, x) =>
            x.Length <= 4 && (r.Settings.AutoClassify || x.Length > 0) && x.All(s => CatalogDocumentJobs.Skills.Contains(s)));
        RuleFor(x => x.Settings.Levels).Cascade(CascadeMode.Stop).NotNull().Must((r, x) =>
            x.Length <= 7 && (r.Settings.AutoClassify || x.Length > 0) && x.All(s => CatalogDocumentJobs.Levels.Contains(s)));
        RuleFor(x => x.Settings.Count).InclusiveBetween(1, CatalogDocumentJobs.MaxQuestionsPerRun);
        RuleFor(x => x.Settings.Instruction).NotNull().MaximumLength(1000);
        RuleFor(x => x.Settings.IdempotencyKey).NotEmpty().MaximumLength(100);
        });
    }
}

public sealed class RunCatalogDocumentJobValidator : AbstractValidator<RunCatalogDocumentJobCommand>
{
    public RunCatalogDocumentJobValidator()
    {
        RuleFor(x => x.ExpectedCompletedBatches).GreaterThanOrEqualTo(0);
    }
}

internal static class CatalogDocumentJobs
{
    internal static readonly string[] Skills = ["Grammar", "Vocabulary", "Reading", "Listening"];
    internal static readonly string[] Levels = ["PreA1", "A1", "A2", "B1", "B2", "C1", "C2"];
    // Count is a target number of questions per processing batch.
    internal const int MaxQuestionsPerRun = 40;
    // One AI request stays small enough to finish in time; further requests top up a short result.
    internal const int QuestionsPerCall = 10;
    internal const int MaxGenerationCalls = 3;
    // The whole run must end before the browser (220 s) and hosting front-end (about 230 s) time limits.
    internal static readonly TimeSpan GenerationBudget = TimeSpan.FromSeconds(200);
    internal static readonly TimeSpan MinimumFollowUp = TimeSpan.FromSeconds(45);
    // Tolerant text comparison for source evidence: ignores case, spacing, quote and dash styles, numbered blanks and
    // punctuation, but never the words themselves, so a quotation or copied passage must still come from the source.
    internal static string NormalizeForMatch(string text) => CatalogEvidenceText.Normalize(text);

    /// <summary>
    /// An extracted entry whose quotation is not found in its segment gets one that is: the first sentence of its passage,
    /// or else its first stem, when that text is in a source segment. Entries whose quotes are fine are left alone; one
    /// with no quotable text keeps its quotes and is refused as before.
    /// </summary>
    internal static CatalogGeneratedProposal WithSourceQuotes(CatalogGeneratedProposal p, IReadOnlyList<CatalogGenerationSource> sources)
    {
        if (p.References is null || sources.Count == 0) return p;
        bool Found(CatalogGeneratedReference r) => r is not null && NormalizeForMatch(r.Quote ?? "") is { Length: >= 3 } quote &&
            sources.Any(s => s.SegmentId == r.SegmentId && NormalizeForMatch(s.Text).Contains(quote, StringComparison.Ordinal));
        if (p.References.Count > 0 && p.References.All(Found)) return p;
        var candidates = new List<string>();
        var passage = p.Set?.Stimulus?.Text ?? p.Set?.Stimulus?.Transcript;
        if (!string.IsNullOrWhiteSpace(passage))
            candidates.AddRange(Regex.Split(passage, @"(?<=[.!?])\s+").Where(x => x.Split(' ', StringSplitOptions.RemoveEmptyEntries).Length is >= 3 and <= 40).Take(3));
        candidates.AddRange((p.Question is not null ? [p.Question] : p.Set?.Questions ?? [])
            .Select(q => q?.Prompt ?? "").Where(x => x.Split(' ', StringSplitOptions.RemoveEmptyEntries).Length is >= 3 and <= 40));
        foreach (var candidate in candidates)
        {
            var quote = NormalizeForMatch(candidate);
            if (quote.Length < 8) continue;
            var segment = sources.FirstOrDefault(s => NormalizeForMatch(s.Text).Contains(quote, StringComparison.Ordinal));
            if (segment is not null) return p with { References = [new CatalogGeneratedReference(segment.SegmentId, candidate.Trim())] };
        }
        return p;
    }

    private static readonly Regex KeyHeading = new(@"^\W*(?:answer\s*keys?|answers?|keys?|đáp\s*án|dap\s*an)\W*$",
        RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);
    private static readonly Regex KeyLine = new(@"^\s*\d{1,3}\s*[.):]\s*([A-H](?:\s*[,;/&]\s*[A-H])*)\s*$", RegexOptions.CultureInvariant);

    /// <summary>The normalized lines after the last answer-key heading, when that heading is in the second half of the text.</summary>
    internal static HashSet<string> AnswerKeyLines(string corpus)
    {
        var lines = corpus.Replace("\r\n", "\n").Split('\n');
        var heading = Array.FindLastIndex(lines, line => KeyHeading.IsMatch(line));
        if (heading < 0 || heading < lines.Length / 2) return [];
        return lines.Skip(heading + 1).Where(line => KeyLine.IsMatch(line))
            .Select(line => NormalizeForMatch(line.Trim())).ToHashSet(StringComparer.Ordinal);
    }

    /// <summary>
    /// A key quoted as one answer-key line ("16. A, C") counts only when that exact line is in the key section and its
    /// letters are exactly the options the proposal marks correct (for a single question).
    /// </summary>
    internal static bool KeyLineMatches(string evidence, IReadOnlySet<string> keyLines, IReadOnlyList<CatalogQuestionInput> questions)
    {
        var match = KeyLine.Match(evidence.Trim());
        if (!match.Success || questions.Count != 1 || !keyLines.Contains(NormalizeForMatch(evidence.Trim()))) return false;
        var letters = Regex.Matches(match.Groups[1].Value, "[A-H]").Select(m => m.Value).ToHashSet(StringComparer.Ordinal);
        var marked = questions[0].Options.Where(o => o.IsCorrect)
            .Select(o => (o.OptionKey ?? "").Trim().ToUpperInvariant()).ToHashSet(StringComparer.Ordinal);
        return letters.Count > 0 && letters.SetEquals(marked);
    }
    internal static IEnumerable<string> Stems(CatalogGeneratedProposal p) =>
        (p.Question is not null ? new[] { p.Question } : p.Set?.Questions ?? [])
            .Where(q => q is not null && !string.IsNullOrWhiteSpace(q.Prompt))
            .Select(q => q.Prompt.Length <= 90 ? q.Prompt : q.Prompt[..90]);
    internal static CatalogGenerationSource[] NextSources(CatalogGenerationSource[] sources, int processed)
    {
        var length = 0;
        var batch = new List<CatalogGenerationSource>();
        foreach (var document in sources.Skip(processed).GroupBy(s => s.DocumentId))
        {
            // Keep a document together when it fits. Oversized documents resume at a source segment boundary.
            if (batch.Count > 0 && length + document.Sum(s => s.Text.Length) > 80000) break;
            foreach (var segment in document)
            {
                if (length + segment.Text.Length > 80000) return batch.ToArray();
                batch.Add(segment);
                length += segment.Text.Length;
            }
        }
        return batch.ToArray();
    }
    internal static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
    { PropertyNameCaseInsensitive = true, Converters = { new JsonStringEnumConverter() } };
    internal static CatalogDocumentManifest Empty => new("", "", false, []);
    internal static T Read<T>(string text) => JsonSerializer.Deserialize<T>(text, Json) ?? throw new InvalidOperationException("Invalid catalog document data.");
    internal static CatalogDocumentManifest ReadManifest(string text) =>
        string.IsNullOrWhiteSpace(text) || text == "{}" ? Empty : Read<CatalogDocumentManifest>(text).WithDefaults();
    internal static string Write<T>(T value) => JsonSerializer.Serialize(value, Json);
    internal static string Normalize(string text) => Regex.Replace(text.Normalize(NormalizationForm.FormKC), @"\s+", " ").Trim();
    internal static async Task<ContentJob> JobAsync(IApplicationDbContext db, long bankId, long id, CancellationToken ct, bool track = false)
    {
        var query = track ? db.ContentJobs : db.ContentJobs.AsNoTracking();
        return await query.SingleOrDefaultAsync(j => j.Id == id && j.BankId == bankId && j.Kind == "CatalogDocument", ct)
            ?? throw new NotFoundException("Document job", id);
    }
    internal static async Task<CatalogDocumentDto> SourceAsync(IApplicationDbContext db, SourceDocumentVersion d, CancellationToken ct)
    {
        var segments = await db.SourceSegments.AsNoTracking().Where(s => s.DocumentVersionId == d.Id).OrderBy(s => s.Id).ToArrayAsync(ct);
        return new(d.Id, d.Citation, d.ByteSize, d.ExtractionStatus, Read<string[]>(d.ExtractionWarningsJson),
            segments.Select(s => new CatalogDocumentSegmentDto(s.Id, s.PageNumber,
                Read<Dictionary<string, string>>(s.LocatorJson).GetValueOrDefault("location", "Document text"), s.ExtractedText)).ToArray());
    }
    internal static async Task<CatalogDocumentJobDto> DtoAsync(IApplicationDbContext db, ContentJob job, BankType bank, CancellationToken ct)
    {
        var sourceIds = await db.ContentJobSources.AsNoTracking().Where(x => x.ContentJobId == job.Id).OrderBy(x => x.DisplayOrder).Select(x => x.DocumentVersionId).ToArrayAsync(ct);
        var sources = await db.SourceDocumentVersions.AsNoTracking().Where(d => sourceIds.Contains(d.Id) && d.BankId == job.BankId).ToDictionaryAsync(d => d.Id, ct);
        var dtos = new List<CatalogDocumentDto>();
        foreach (var id in sourceIds) dtos.Add(await SourceAsync(db, sources[id], ct));
        return new(job.Id, bank, job.Status, job.ErrorCode, job.LeaseUntil, Read<CatalogDocumentSettings>(job.ParametersJson), dtos,
            ReadManifest(job.ResultManifestJson), job.UpdatedAt);
    }
    internal static async Task<CatalogEntryDto> EntryAsync(IApplicationDbContext db, QuestionBank bank, string id, CancellationToken ct)
    {
        var (kind, versionId) = CatalogReader.ParseId(id);
        return (await CatalogReader.EntriesAsync(db, bank, [new(kind, versionId, versionId, DateTimeOffset.UtcNow)], ct))
            .SingleOrDefault() ?? throw new ConflictException(
                "This saved content was removed from the bank. Start a new document run to create a new draft.",
                "CATALOG_SAVED_ENTRY_REMOVED");
    }
}

public sealed class UploadCatalogDocumentHandler(IApplicationDbContext db, ICurrentUserService user,
    IFileStorageService storage, IAssetReconciliationService journal, ICatalogDocumentReader reader, ICatalogDocumentStorage documentStorage)
    : IRequestHandler<UploadCatalogDocumentCommand, CatalogDocumentDto>
{
    public async Task<CatalogDocumentDto> Handle(UploadCatalogDocumentCommand r, CancellationToken ct)
    {
        var actor = await CatalogAuthoringAccess.RequireAsync(db, user, ct);
        var bank = await CatalogAuthoringAccess.BankAsync(db, r.BankType, ct);
        if (r.Length is <= 0 or > 20 * 1024 * 1024) throw new ConflictException("Choose a document up to 20 MB.", "CATALOG_DOCUMENT_SIZE");
        await using var memory = new MemoryStream(); var buffer = new byte[81920]; int count;
        while ((count = await r.Content.ReadAsync(buffer, ct)) > 0)
        {
            if (memory.Length + count > 20 * 1024 * 1024) throw new ConflictException("Choose a document up to 20 MB.", "CATALOG_DOCUMENT_SIZE");
            await memory.WriteAsync(buffer.AsMemory(0, count), ct);
        }
        var bytes = memory.ToArray();
        var text = reader.Read(bytes, r.FileName, ct); // Validate/read before uploading; no OCR or external AI here.
        var hash = Convert.ToHexStringLower(SHA256.HashData(bytes));
        var existing = await db.SourceDocumentVersions.AsNoTracking().FirstOrDefaultAsync(d => d.BankId == bank.BankId && d.Sha256 == hash && !d.MediaType.StartsWith("audio/"), ct);
        if (existing is not null) return await CatalogDocumentJobs.SourceAsync(db, existing, ct);
        var name = Path.GetFileName(r.FileName); if (name.Length > 240) name = name[^240..];
        var key = storage.GenerateStorageKey(name);
        var operation = await journal.RecordOperationAsync("catalog_upload", key, null, bank.BankId, "CatalogSource", ct);
        memory.Position = 0;
        await documentStorage.UploadDocumentAtKeyAsync(memory, name, text.MediaType, key, ct);
        var source = new SourceDocumentVersion { BankId = bank.BankId, DocumentKey = $"document:{Guid.NewGuid():N}",
            StorageKey = key, Sha256 = hash, MediaType = text.MediaType, ByteSize = bytes.LongLength, Citation = name,
            CreatedBy = actor.Id, ExtractionStatus = text.Warnings.Any(w => w.StartsWith("CATALOG_UNREADABLE_PAGE:")) ? "Partial" : "Completed",
            ExtractionWarningsJson = CatalogDocumentJobs.Write(text.Warnings) };
        await db.ExecuteCatalogAuthoringAsync(async token =>
        {
            db.SourceDocumentVersions.Add(source); await db.SaveChangesAsync(token);
            foreach (var segment in text.Segments) db.SourceSegments.Add(new SourceSegment { DocumentVersionId = source.Id,
                PageNumber = segment.PageNumber, LocatorJson = CatalogDocumentJobs.Write(new { location = segment.Location }),
                ExtractedText = segment.Text, ExtractionMethod = "TextOnly" });
            await db.SaveChangesAsync(token);
        }, ct);
        await journal.MarkCompletedAsync(operation, ct);
        return await CatalogDocumentJobs.SourceAsync(db, source, ct);
    }
}

public sealed class StartCatalogDocumentJobHandler(IApplicationDbContext db, ICurrentUserService user)
    : IRequestHandler<StartCatalogDocumentJobCommand, CatalogDocumentJobDto>
{
    public async Task<CatalogDocumentJobDto> Handle(StartCatalogDocumentJobCommand r, CancellationToken ct)
    {
        var actor = await CatalogAuthoringAccess.RequireAsync(db, user, ct);
        var bank = await CatalogAuthoringAccess.BankAsync(db, r.BankType, ct); ContentJob job = null!;
        await db.ExecuteCatalogAuthoringAsync(async token =>
        {
            var parameters = CatalogDocumentJobs.Write(r.Settings);
            job = (await db.ContentJobs.SingleOrDefaultAsync(j => j.RequestedBy == actor.Id && j.IdempotencyKey == r.Settings.IdempotencyKey, token))!;
            if (job is not null)
            {
                if (job.BankId != bank.BankId || job.ParametersJson != parameters) // jsonb whitespace/order may differ; compare typed payload below.
                    if (job.BankId != bank.BankId || CatalogDocumentJobs.Write(CatalogDocumentJobs.Read<CatalogDocumentSettings>(job.ParametersJson)) != parameters)
                        throw new ConflictException("The request key is already used for different settings.", "CATALOG_REQUEST_CONFLICT");
                return;
            }
            var docs = await db.SourceDocumentVersions.AsNoTracking().Where(d => r.Settings.DocumentIds.Contains(d.Id) && d.BankId == bank.BankId && !d.MediaType.StartsWith("audio/")).ToArrayAsync(token);
            if (docs.Length != r.Settings.DocumentIds.Length) throw new ForbiddenAccessException("Select documents from this bank only.");
            if (docs.Any(d => d.ExtractionStatus == "Partial") && !r.Settings.AcknowledgePartialSources)
                throw new ConflictException("Some pages were not readable. Review that limitation before continuing.", "CATALOG_PARTIAL_SOURCE_ACK_REQUIRED");
            job = new ContentJob { Kind = "CatalogDocument", RequestedBy = actor.Id, BankId = bank.BankId,
                Status = "Queued", ParametersJson = parameters, IdempotencyKey = r.Settings.IdempotencyKey };
            db.ContentJobs.Add(job); await db.SaveChangesAsync(token);
            for (var i = 0; i < r.Settings.DocumentIds.Length; i++) db.ContentJobSources.Add(new ContentJobSource
            { ContentJobId = job.Id, DocumentVersionId = r.Settings.DocumentIds[i], DisplayOrder = i });
            await db.SaveChangesAsync(token);
        }, ct);
        return await CatalogDocumentJobs.DtoAsync(db, job, r.BankType, ct);
    }
}

public sealed class GetCatalogDocumentJobHandler(IApplicationDbContext db, ICurrentUserService user)
    : IRequestHandler<GetCatalogDocumentJobQuery, CatalogDocumentJobDto>
{
    public async Task<CatalogDocumentJobDto> Handle(GetCatalogDocumentJobQuery r, CancellationToken ct)
    {
        await CatalogAuthoringAccess.RequireAsync(db, user, ct); var bank = await CatalogAuthoringAccess.BankAsync(db, r.BankType, ct);
        return await CatalogDocumentJobs.DtoAsync(db, await CatalogDocumentJobs.JobAsync(db, bank.BankId, r.JobId, ct), r.BankType, ct);
    }
}

public sealed class RunCatalogDocumentJobHandler(IApplicationDbContext db, ICurrentUserService user, ICatalogQuestionGenerator generator)
    : IRequestHandler<RunCatalogDocumentJobCommand, CatalogDocumentJobDto>
{
    public async Task<CatalogDocumentJobDto> Handle(RunCatalogDocumentJobCommand r, CancellationToken ct)
    {
        await CatalogAuthoringAccess.RequireAsync(db, user, ct); var bank = await CatalogAuthoringAccess.BankAsync(db, r.BankType, ct);
        ContentJob job = null!; DateTimeOffset? lease = null;
        await db.ExecuteCatalogAuthoringAsync(async token =>
        {
            job = await CatalogDocumentJobs.JobAsync(db, bank.BankId, r.JobId, token, track: true);
            var previous = CatalogDocumentJobs.ReadManifest(job.ResultManifestJson);
            if (job.Status is "Completed" or "Cancelled") return;
            if (r.ExpectedCompletedBatches is int expected && expected != previous.CompletedBatches) return;
            if (job.Status == "Review" && (r.ExpectedCompletedBatches is null || !previous.HasMoreSources)) return;
            if (job.Status == "Processing" && job.LeaseUntil > DateTimeOffset.UtcNow)
                throw new ConflictException("This document is already being processed.", "CATALOG_JOB_PROCESSING");
            var now = DateTimeOffset.UtcNow; lease = new DateTimeOffset(now.Ticks - now.Ticks % 10, TimeSpan.Zero).AddMinutes(5); job.LeaseUntil = lease; job.Status = "Processing"; job.ErrorCode = null;
            job.FinishedAt = null; job.UpdatedAt = DateTimeOffset.UtcNow; await db.SaveChangesAsync(token);
        }, ct);
        if (lease is null) return await CatalogDocumentJobs.DtoAsync(db, job, r.BankType, ct);
        var dto = await CatalogDocumentJobs.DtoAsync(db, job, r.BankType, ct);
        var settings = dto.Settings;
        var allSources = dto.Sources.SelectMany(d => d.Segments.Select(s => new CatalogGenerationSource(s.Id, d.Id, s.Location, s.Text))).ToArray();
        var previousManifest = dto.Manifest;
        var sources = CatalogDocumentJobs.NextSources(allSources, previousManifest.ProcessedSegments);
        var lookups = await CatalogReader.LookupsAsync(db, ct);
        var requestedSkills = settings.AutoClassify ? CatalogDocumentJobs.Skills : settings.Skills;
        var skillIdByCode = lookups.Skills
            .Where(s => requestedSkills.Contains(s.SkillCode, StringComparer.Ordinal))
            .ToDictionary(s => s.SkillAreaId, s => s.SkillCode);
        var existingLabelsBySkill = new Dictionary<string, IReadOnlyList<string>>(StringComparer.Ordinal);
        var existingLabelKeysBySkillId = new Dictionary<int, IReadOnlyDictionary<string, string>>();
        if (db.QuestionContentVersions is not null && db.QuestionDetailLabels is not null && skillIdByCode.Count > 0)
        {
            var activeQuestionIds = (await db.QuestionContentVersions.AsNoTracking()
                .Where(q => q.BankId == bank.BankId && q.DeletedAt == null)
                .Select(q => q.QuestionId)
                .Distinct()
                .ToArrayAsync(ct))
                .ToHashSet();
            var targetSkillIds = skillIdByCode.Keys.ToArray();
            var labelRows = (await db.QuestionDetailLabels.AsNoTracking()
                .Where(l => l.BankId == bank.BankId && targetSkillIds.Contains(l.SkillAreaId))
                .ToArrayAsync(ct))
                .Where(l => activeQuestionIds.Contains(l.QuestionId))
                .ToArray();
            foreach (var skillGroup in labelRows.GroupBy(l => l.SkillAreaId))
            {
                var allDistinct = skillGroup
                    .GroupBy(l => l.LabelKey, StringComparer.Ordinal)
                    .Select(g =>
                    {
                        var earliest = g.OrderBy(x => x.CreatedAt).ThenBy(x => x.QuestionId).First();
                        return new { earliest.Label, earliest.LabelKey, Count = g.Count() };
                    })
                    .OrderByDescending(x => x.Count)
                    .ThenBy(x => x.Label, StringComparer.OrdinalIgnoreCase)
                    .ToArray();
                existingLabelKeysBySkillId[skillGroup.Key] = allDistinct.ToDictionary(x => x.LabelKey, x => x.Label, StringComparer.Ordinal);
                if (skillIdByCode.TryGetValue(skillGroup.Key, out var code))
                    existingLabelsBySkill[code] = allDistinct.Take(50).Select(x => x.Label).ToArray();
            }
        }
        var accepted = new List<CatalogStoredProposal>(); var totalQuestions = 0;
        var rejections = new Dictionary<string, int>(StringComparer.Ordinal);
        void Reject(string reason) => rejections[reason] = rejections.GetValueOrDefault(reason) + 1;
        string ProposalKey(CatalogGeneratedProposal p) => string.Join("|", (p.Question is not null ? [p.Question] : p.Set!.Questions)
            .Select(q => CatalogWorkflowPolicy.Fingerprint(q.Prompt, q.Options.Select(o => o.Content), p.Set?.Stimulus.Text ?? p.Set?.Stimulus.Transcript)));
        var seen = previousManifest.Proposals.Select(p => ProposalKey(p.Proposal)).ToHashSet(StringComparer.Ordinal);
        var alreadyProposed = previousManifest.Proposals.Where(p => !p.Discarded).SelectMany(p => CatalogDocumentJobs.Stems(p.Proposal)).ToList();
        var acceptedStems = previousManifest.Proposals.Where(p => !p.Discarded)
            .SelectMany(p => p.Proposal.Question is not null ? [p.Proposal.Question] : p.Proposal.Set?.Questions ?? [])
            .Select(q => CatalogEvidenceText.PromptKey(q.Prompt)).Where(k => k.Length > 0).ToHashSet(StringComparer.Ordinal);
        string model = "", promptVersion = ""; string? errorCode = null;
        var anyPartial = false; var generatedCount = 0; var calls = 0;
        var isExtract = settings.Mode == "ExtractQuestions";
        // A rationale taken from the source must be found in it; one the model wrote itself is not an extracted explanation.
        var sourceCorpus = isExtract ? string.Join("\n", sources.Select(s => s.Text)) : "";
        // Lines of a separate answer key at the end of the document ("ANSWER KEY" then "1. B", "16. A, C"). A copied key may
        // quote one such line; it must be a whole line of that section, not just text that happens to occur somewhere.
        var sourceKeyLines = isExtract ? CatalogDocumentJobs.AnswerKeyLines(sourceCorpus) : new HashSet<string>();
        var sourceLines = isExtract ? sourceCorpus.Replace("\r\n", "\n").Split('\n') : [];
        var clock = Stopwatch.StartNew();
        // ExtractRequests ask once with the full ceiling (up to MaxQuestionsPerRun) so existing questions aren't silently
        // chopped at QuestionsPerCall; GenerateRequests still ask in smaller chunks and top up when time allows.
        for (var attempt = 0; attempt < CatalogDocumentJobs.MaxGenerationCalls && totalQuestions < settings.Count; attempt++)
        {
            var left = CatalogDocumentJobs.GenerationBudget - clock.Elapsed;
            if (attempt > 0 && left < CatalogDocumentJobs.MinimumFollowUp) break;
            var wanted = settings.Count - totalQuestions;
            var ask = isExtract ? wanted : Math.Min(wanted, CatalogDocumentJobs.QuestionsPerCall);
            // No network call is made while holding the database authoring lock. The shared budget keeps the whole
            // request below the browser and hosting time limits.
            using var budget = CancellationTokenSource.CreateLinkedTokenSource(ct);
            budget.CancelAfter(left);
            CatalogGenerationResult generated;
            try
            {
                generated = await generator.GenerateAsync(new(settings.Mode,
                    settings.AutoClassify ? CatalogDocumentJobs.Skills : settings.Skills,
                    settings.AutoClassify ? CatalogDocumentJobs.Levels : settings.Levels, ask,
                    settings.Instruction, lookups, sources, settings.AutoClassify,
                    alreadyProposed.TakeLast(60).ToArray(), existingLabelsBySkill), budget.Token);
            }
            catch (OperationCanceledException) { generated = new("", "", [], true, "CATALOG_AI_REQUEST_INTERRUPTED"); }
            calls++;
            if (generated.ErrorCode is not null)
            {
                // The first request decides the outcome. A failed follow-up must not discard what was already gathered.
                if (attempt == 0) errorCode = generated.ErrorCode; else anyPartial = true;
                break;
            }
            model = generated.Model; promptVersion = generated.PromptVersion;
            anyPartial |= generated.Partial;
            generatedCount += generated.Proposals.Count;
            var acceptedBefore = accepted.Count;
            // Labels are removed before fingerprints are taken, so duplicate detection sees the text that will be saved.
            IReadOnlyList<CatalogGeneratedProposal> proposals = isExtract
                ? CatalogSourceRepair.GroupClozeBlanks(generated.Proposals.Select(StripOptionLabels).ToArray(), sourceLines, lookups)
                : generated.Proposals;
            var candidateFingerprints = proposals
                .Where(p => p is not null && (p.Question is not null || p.Set?.Questions is not null))
                .SelectMany(p => (p.Question is not null ? [p.Question] : p.Set!.Questions)
                    .Where(q => q?.Options is not null)
                    .Select(q => CatalogWorkflowPolicy.Fingerprint(q.Prompt ?? "", q.Options.Select(o => o?.Content ?? ""), p.Set?.Stimulus?.Text ?? p.Set?.Stimulus?.Transcript)))
                .Distinct(StringComparer.Ordinal).ToArray();
            var existingDuplicates = (db.QuestionContentVersions is null || candidateFingerprints.Length == 0)
                ? new Dictionary<string, long>(StringComparer.Ordinal)
                : (await db.QuestionContentVersions.AsNoTracking()
                    .Where(v => candidateFingerprints.Contains(v.DuplicateFingerprint) && v.DeletedAt == null && v.ReviewStatus == "Approved")
                    .Select(v => new { v.DuplicateFingerprint, v.BankId })
                    .ToArrayAsync(ct))
                    .GroupBy(v => v.DuplicateFingerprint, StringComparer.Ordinal)
                    .ToDictionary(g => g.Key, g => g.Any(x => x.BankId == bank.BankId) ? bank.BankId : g.First().BankId, StringComparer.Ordinal);

            foreach (var rawProposal in proposals)
            {
                // A reading/listening set is kept whole, so the total may pass the target by at most one set.
                if (totalQuestions >= settings.Count) { Reject("COUNT_LIMIT"); continue; }
                var proposal = SanitizeProposalDetailLabel(NormalizeProposal(rawProposal, lookups), existingLabelKeysBySkillId);
                if (isExtract)
                {
                    proposal = CatalogDocumentJobs.WithSourceQuotes(CatalogSourceRepair.Repair(proposal, sourceLines), sources);
                    if (proposal.Question is not null && CatalogSourceRepair.HasInventedOptions(proposal.Question, sourceLines)) { Reject("OPTIONS_INVALID"); continue; }
                }
                var reason = ProposalRejection(proposal, settings, sources, lookups);
                if (reason is not null) { Reject(reason); continue; }
                if (!seen.Add(ProposalKey(proposal))) { Reject("DUPLICATE"); continue; }
                var stemKeys = (proposal.Question is not null ? [proposal.Question] : proposal.Set!.Questions)
                    .Select(q => CatalogEvidenceText.PromptKey(q.Prompt)).ToArray();
                if (isExtract && stemKeys.Length > 0 && stemKeys.All(k => k.Length > 0 && acceptedStems.Contains(k))) { Reject("DUPLICATE"); continue; }
                var questions = proposal.Question is not null ? [proposal.Question] : proposal.Set!.Questions;
                if (totalQuestions + questions.Length > CatalogDocumentJobs.MaxQuestionsPerRun) { Reject("COUNT_LIMIT"); continue; }
                totalQuestions += questions.Length;
                var reviewed = proposal;
                if (isExtract)
                {
                    var evidence = proposal.AnswerEvidenceQuote;
                    var labelledKey = evidence is { Length: > 0 } && Regex.IsMatch(evidence, @"\b(answers?|key|correct)\b|đáp\s*án|dap\s*an", RegexOptions.IgnoreCase) &&
                        CatalogDocumentJobs.NormalizeForMatch(evidence) is { Length: >= 3 } normalizedEvidence &&
                        sources.Any(s => CatalogDocumentJobs.NormalizeForMatch(s.Text).Contains(normalizedEvidence, StringComparison.Ordinal));
                    var hasSourceKey = labelledKey || evidence is { Length: > 0 } && CatalogDocumentJobs.KeyLineMatches(evidence, sourceKeyLines,
                        proposal.Question is not null ? [proposal.Question] : proposal.Set!.Questions);
                    CatalogQuestionInput Extract(CatalogQuestionInput q)
                    {
                        var keyed = hasSourceKey || CatalogSourceRepair.KeyMatchesSource(q, sourceLines);
                        return q with
                        {
                            Explanation = new(keyed && !string.IsNullOrWhiteSpace(q.Explanation.Rationale) &&
                                CatalogEvidenceText.IsSupportedBy(sourceCorpus, q.Explanation.Rationale.Trim())
                                ? q.Explanation.Rationale.Trim() : ""),
                            Options = q.Options.Select(o => o with { IsCorrect = keyed && o.IsCorrect }).ToArray()
                        };
                    }
                    var extractedQuestion = proposal.Question is null ? null : Extract(proposal.Question);
                    var extractedSet = proposal.Set is null ? null : proposal.Set with { Questions = proposal.Set.Questions.Select(Extract).ToArray() };
                    var extractedWarnings = proposal.Warnings.ToList();
                    void AddExtractWarning(string code)
                    {
                        if (!extractedWarnings.Contains(code, StringComparer.Ordinal)) extractedWarnings.Add(code);
                    }
                    var extractedKeys = (extractedQuestion is not null ? [extractedQuestion] : extractedSet!.Questions).All(q => q.Options.Any(o => o.IsCorrect));
                    AddExtractWarning(extractedKeys ? "SOURCE_ANSWER_REVIEW_REQUIRED" : "MISSING_SOURCE_ANSWER");
                    var extractedQuestions = extractedQuestion is not null ? [extractedQuestion] : extractedSet!.Questions;
                    if (extractedQuestions.Any(q => string.IsNullOrWhiteSpace(q.Explanation.Rationale)))
                        AddExtractWarning("EXPLANATION_REVIEW_REQUIRED");
                    reviewed = proposal with { Question = extractedQuestion, Set = extractedSet, Warnings = extractedWarnings.ToArray() };
                }
                if (reviewed.Set?.SkillCode == "Listening") reviewed = reviewed with { Warnings = reviewed.Warnings.Append("AUDIO_REQUIRED").ToArray() };
                var proposalFingerprints = questions.Select(q => CatalogWorkflowPolicy.Fingerprint(
                    q.Prompt, q.Options.Select(o => o.Content), proposal.Set?.Stimulus.Text ?? proposal.Set?.Stimulus.Transcript));
                var matchedBanks = proposalFingerprints.Where(existingDuplicates.ContainsKey).Select(fp => existingDuplicates[fp]).ToArray();
                if (matchedBanks.Length > 0)
                {
                    var dupWarning = matchedBanks.Contains(bank.BankId) ? "DUPLICATE_IN_BANK" : "DUPLICATE_OTHER_BANK";
                    if (!reviewed.Warnings.Contains(dupWarning, StringComparer.Ordinal))
                        reviewed = reviewed with { Warnings = reviewed.Warnings.Append(dupWarning).ToArray() };
                }
                accepted.Add(new(reviewed with { Id = $"p{previousManifest.Proposals.Count + accepted.Count + 1}" }));
                acceptedStems.UnionWith(stemKeys);
                alreadyProposed.AddRange(CatalogDocumentJobs.Stems(proposal));
            }
            if (accepted.Count == acceptedBefore) break; // No progress: asking again would only repeat the result.
            // Ask again only when this request was deliberately capped or the model said it had more to give.
            if (!(ask < wanted || generated.Partial)) break;
        }
        var rejectedTotal = rejections.Where(x => x.Key != "COUNT_LIMIT").Sum(x => x.Value);
        var reasons = new Dictionary<string, int>(previousManifest.RejectionReasons ?? new Dictionary<string, int>(), StringComparer.Ordinal);
        foreach (var (reason, count) in rejections) reasons[reason] = reasons.GetValueOrDefault(reason) + count;
        var hitExtractLimit = isExtract && rejections.GetValueOrDefault("COUNT_LIMIT") > 0;
        var limitedByCount = previousManifest.LimitedByCount || hitExtractLimit;
        var shortOfTarget = !isExtract && totalQuestions < settings.Count;
        var partial = previousManifest.Partial || anyPartial || rejectedTotal > 0 || limitedByCount || shortOfTarget;
        var combinedProposals = previousManifest.Proposals.Concat(accepted).ToArray();
        var completionStatus = isExtract && CatalogCompletionPlanner.AnyNeedsCompletion(combinedProposals)
            ? "Pending"
            : previousManifest.CompletionStatus == "Done" ? "Done" : "NotNeeded";
        // Complete with a bounded independent token: disconnected clients must not leave a false processing state.
        using var finish = new CancellationTokenSource(TimeSpan.FromSeconds(10));
        await db.ExecuteCatalogAuthoringAsync(async token =>
        {
            var fresh = await CatalogDocumentJobs.JobAsync(db, bank.BankId, r.JobId, token);
            if (fresh.Status != "Processing" || fresh.LeaseUntil != lease) return; // cancelled or claimed by a later retry
            job.Status = errorCode is null ? "Review" : "Failed"; job.ErrorCode = errorCode;
            job.ResultManifestJson = errorCode is not null ? CatalogDocumentJobs.Write(previousManifest)
                : CatalogDocumentJobs.Write(new CatalogDocumentManifest(model, promptVersion, partial,
                    combinedProposals, previousManifest.ProcessedSegments + sources.Length,
                    allSources.Length, previousManifest.CompletedBatches + 1, previousManifest.AiCalls + calls,
                    previousManifest.GeneratedProposals + generatedCount, previousManifest.RejectedProposals + rejectedTotal, reasons,
                    limitedByCount, completionStatus));
            job.LeaseUntil = null; job.FinishedAt = DateTimeOffset.UtcNow; job.UpdatedAt = DateTimeOffset.UtcNow;
            await db.SaveChangesAsync(token);
        }, finish.Token);
        return await CatalogDocumentJobs.DtoAsync(db, await CatalogDocumentJobs.JobAsync(db, bank.BankId, r.JobId, finish.Token), r.BankType, finish.Token);
    }

    internal static CatalogGeneratedProposal SanitizeProposalDetailLabel(
        CatalogGeneratedProposal p,
        IReadOnlyDictionary<int, IReadOnlyDictionary<string, string>>? existingBySkill = null)
    {
        CatalogQuestionInput Sanitize(CatalogQuestionInput q)
        {
            var normalized = CatalogDetailLabel.NormalizeForAi(q.DetailLabel);
            var label = normalized?.Label;
            if (normalized is not null &&
                existingBySkill is not null &&
                existingBySkill.TryGetValue(q.SkillAreaId, out var existingInSkill) &&
                existingInSkill.TryGetValue(normalized.Key, out var canonical))
            {
                label = canonical;
            }

            return q with
            {
                DetailLabel = label
            };
        }

        if (p.Question is not null)
            return p with { Question = Sanitize(p.Question) };

        if (p.Set is not null && p.Set.Questions is not null)
            return p with { Set = p.Set with { Questions = p.Set.Questions.Select(Sanitize).ToArray() } };

        return p;
    }

    // Repairs what is unambiguous in the model's wrapper instead of rejecting the whole proposal: a set's skill follows its
    // passage, every question in a set follows the set, identifiers and audio keys belong to the server, and an omitted
    // note is empty. Evidence quotes, options, verbatim copying, the selected skills and levels, and a skill id that does
    // not match the skill the model named are still checked afterwards.
    internal static CatalogGeneratedProposal NormalizeProposal(CatalogGeneratedProposal p, CatalogLookupDto lookups)
    {
        if (p is null) return p!;
        var result = p with { Warnings = (p.Warnings ?? []).Where(w => w is not null).ToArray(), References = CompactReferences(p.References) };
        int SkillId(string? code, int current) => lookups.Skills.FirstOrDefault(s => s.SkillCode == code)?.SkillAreaId ?? current;
        CatalogQuestionInput Repair(CatalogQuestionInput q, string? forcedSkill)
        {
            var code = forcedSkill ?? q.SkillCode;
            return q with
            {
                Id = null, SupersedesVersionId = null, ExpectedUpdatedAt = null,
                SkillCode = code, SkillAreaId = forcedSkill is null ? q.SkillAreaId : SkillId(code, q.SkillAreaId),
                Options = q.Options ?? [],
                Explanation = q.Explanation is null ? new CatalogExplanation("") : q.Explanation with { Rationale = q.Explanation.Rationale ?? "" }
            };
        }
        if (result.Set is null)
            return result.Question is null ? result : result with { EntryKind = "question", Question = Repair(result.Question, null) };
        if (result.Question is not null) return result;
        var set = result.Set;
        var setSkill = SetSkill(set);
        return result with
        {
            EntryKind = "questionSet",
            Set = set with
            {
                Id = null, SupersedesVersionId = null, ExpectedUpdatedAt = null,
                SkillCode = setSkill ?? set.SkillCode,
                SkillAreaId = setSkill is null || setSkill == set.SkillCode ? set.SkillAreaId : SkillId(setSkill, set.SkillAreaId),
                Stimulus = set.Stimulus is null ? null! : set.Stimulus with { Kind = setSkill ?? set.Stimulus.Kind, AudioStorageKey = null },
                Questions = set.Questions?.Select(q => q is null ? q : Repair(q, setSkill)).ToArray()!
            }
        };
    }

    // The model often cites the same passage once per question. Every reference is later attached to every question of the
    // set, so repeats multiply into dozens of stored rows and identical source chips. Exact repeats are dropped and one
    // segment keeps at most three quotations; each was already verified against its segment. Anything malformed is left
    // alone so validation still rejects it.
    internal const int MaxQuotesPerSegment = 3;

    internal static IReadOnlyList<CatalogGeneratedReference> CompactReferences(IReadOnlyList<CatalogGeneratedReference>? references)
    {
        if (references is null || references.Any(r => r is null || r.Quote is null)) return references!;
        var seen = new HashSet<(long SegmentId, string Quote)>();
        var perSegment = new Dictionary<long, int>();
        var kept = new List<CatalogGeneratedReference>();
        foreach (var reference in references)
        {
            if (!seen.Add((reference.SegmentId, CatalogEvidenceText.Normalize(reference.Quote)))) continue;
            var count = perSegment.GetValueOrDefault(reference.SegmentId);
            if (count >= MaxQuotesPerSegment) continue;
            perSegment[reference.SegmentId] = count + 1;
            kept.Add(reference);
        }
        return kept;
    }

    // Extracted options keep the source's own label ("A/ involved"), but the label already lives in OptionKey and would be
    // shown twice ("A. A/ involved"). Only a label that repeats the option's own key is removed and the words are untouched,
    // so the verbatim check against the source still passes.
    private static readonly Regex OptionLabel = new(@"^\s*\(?(?<label>[A-Za-z])[.):/]\s+(?=\S)", RegexOptions.Compiled);

    // Extracted prompts also keep the source's own question number; the rule lives in CatalogPromptText so the draft writer
    // applies the same one to everything that is saved.
    internal static string StripQuestionNumber(string? prompt) => CatalogPromptText.StripQuestionNumber(prompt);

    internal static CatalogGeneratedProposal StripOptionLabels(CatalogGeneratedProposal p)
    {
        if (p is null) return p!;
        CatalogOptionInput StripOption(CatalogOptionInput o)
        {
            if (o?.Content is null || o.OptionKey?.Length != 1) return o!;
            var match = OptionLabel.Match(o.Content);
            return match.Success && string.Equals(match.Groups["label"].Value, o.OptionKey, StringComparison.OrdinalIgnoreCase)
                ? o with { Content = o.Content[match.Length..] }
                : o;
        }
        CatalogQuestionInput StripQuestion(CatalogQuestionInput q) =>
            q is null ? q! : q with
            {
                Prompt = StripQuestionNumber(q.Prompt),
                Options = q.Options is null ? q.Options! : q.Options.Select(StripOption).ToArray()
            };
        return p with
        {
            Question = p.Question is null ? null : StripQuestion(p.Question),
            Set = p.Set?.Questions is null ? p.Set : p.Set with { Questions = p.Set.Questions.Select(StripQuestion).ToArray() }
        };
    }

    // A set is Reading or Listening: take the model's own answer, then the passage kind, then whichever text it filled in.
    private static string? SetSkill(CatalogSetInput set)
    {
        static string? Canonical(string? value) =>
            string.Equals(value, "Reading", StringComparison.OrdinalIgnoreCase) ? "Reading" :
            string.Equals(value, "Listening", StringComparison.OrdinalIgnoreCase) ? "Listening" : null;
        return Canonical(set.SkillCode) ?? Canonical(set.Stimulus?.Kind)
            ?? (set.Stimulus is null ? null : !string.IsNullOrWhiteSpace(set.Stimulus.Text) ? "Reading"
                : !string.IsNullOrWhiteSpace(set.Stimulus.Transcript) ? "Listening" : null);
    }

    // Returns why a proposal cannot be shown to the Coordinator, or null when it is acceptable. The reason codes are
    // stored in the job so the user can see what was dropped instead of an unexplained short result.
    internal static string? ProposalRejection(CatalogGeneratedProposal p, CatalogDocumentSettings settings, CatalogGenerationSource[] sources, CatalogLookupDto lookups)
    {
        const string NoEvidence = "SHAPE_NO_EVIDENCE", Entry = "SHAPE_ENTRY", SetShape = "SHAPE_SET", QuestionShape = "SHAPE_QUESTION",
            Quote = "QUOTE_NOT_IN_SOURCE", Skill = "SKILL_NOT_SELECTED", Level = "LEVEL_NOT_SELECTED",
            SkillInvalid = "SKILL_INVALID", Options = "OPTIONS_INVALID", Verbatim = "NOT_VERBATIM";
        if (p is null || p.Warnings is null || p.Warnings.Any(w=>w is null)) return Entry;
        if (p.References is null || p.References.Count == 0 || p.References.Count > 20) return NoEvidence;
        if (p.References.Any(r => r is null || string.IsNullOrWhiteSpace(r.Quote))) return NoEvidence;
        // Evidence must still come from the cited segment, but case, spacing, quote styles and blanks are ignored.
        foreach (var reference in p.References)
        {
            var quote = CatalogDocumentJobs.NormalizeForMatch(reference.Quote);
            if (quote.Length < 3 || !sources.Any(s => s.SegmentId == reference.SegmentId &&
                CatalogDocumentJobs.NormalizeForMatch(s.Text).Contains(quote, StringComparison.Ordinal))) return Quote;
        }
        var questions = p.EntryKind == "question" && p.Question is not null && p.Set is null ? [p.Question]
            : p.EntryKind == "questionSet" && p.Set is not null && p.Question is null ? p.Set.Questions : null;
        if (questions is null || questions.Length is < 1 or > 20) return Entry;
        if (p.Set is not null)
        {
            if (p.Set.Stimulus is null || p.Set.Questions is null || p.Set.Title is null || p.Set.Title.Length > 300 ||
                p.Set.SkillCode is not ("Reading" or "Listening")) return SetShape;
            if (!lookups.Skills.Any(s => s.SkillCode == p.Set.SkillCode && s.SkillAreaId == p.Set.SkillAreaId)) return SkillInvalid;
            if (p.Set.Questions.Any(q => q is null)) return QuestionShape;
            if (p.Set.Stimulus.Kind != p.Set.SkillCode || p.Set.Questions.Any(q => q.SkillCode != p.Set.SkillCode) ||
                p.Set.Stimulus.AudioStorageKey is not null) return SetShape;
        }
        if (p.Question is not null && p.Question.SkillCode is not ("Grammar" or "Vocabulary")) return Entry;
        var allText = CatalogDocumentJobs.NormalizeForMatch(string.Join("\n", sources.Select(s => s.Text)));
        var allowedSkills = settings.AutoClassify ? CatalogDocumentJobs.Skills : settings.Skills;
        var allowedLevels = settings.AutoClassify ? CatalogDocumentJobs.Levels : settings.Levels;
        foreach (var q in questions)
        {
            if (q is null) return QuestionShape;
            if (q.Type is not (QuestionType.SingleChoice or QuestionType.MultipleChoice)) return Options;
            if (!allowedSkills.Contains(q.SkillCode)) return Skill;
            if (q.TargetCefr is not null && !allowedLevels.Contains(q.TargetCefr)) return Level;
            if (q.Id is not null || q.SupersedesVersionId is not null || q.Explanation is null) return QuestionShape;
            if (q.Options is null) return Options;
            if (q.Options.Length is < 2 or > 8 || string.IsNullOrWhiteSpace(q.Prompt) || q.Prompt.Length > 20000 ||
                q.Options.Any(o => o is null || string.IsNullOrWhiteSpace(o.OptionKey) || o.Content is null || o.Content.Length > 10000)) return Options;
            if (!lookups.Skills.Any(s=>s.SkillCode==q.SkillCode && s.SkillAreaId==q.SkillAreaId)) return SkillInvalid;
            if (q.MaxPoints is <=0 or >1000 || q.Options.Select(o=>o.OptionKey).Distinct(StringComparer.Ordinal).Count()!=q.Options.Length) return Options;
            if (q.Explanation.Rationale is null || q.Explanation.Rationale.Length>20000) return QuestionShape;
            if (settings.Mode == "ExtractQuestions" && (!allText.Contains(CatalogDocumentJobs.NormalizeForMatch(q.Prompt), StringComparison.Ordinal) ||
                q.Options.Any(o => !allText.Contains(CatalogDocumentJobs.NormalizeForMatch(o.Content), StringComparison.Ordinal)))) return Verbatim;
        }
        if (settings.Mode == "ExtractQuestions" && p.Set?.Stimulus.Text is { Length: > 0 } passage &&
            !allText.Contains(CatalogDocumentJobs.NormalizeForMatch(passage), StringComparison.Ordinal)) return Verbatim;
        return null;
    }
}

public sealed class CompleteCatalogDocumentJobHandler(IApplicationDbContext db, ICurrentUserService user, ICatalogQuestionCompleter completer)
    : IRequestHandler<CompleteCatalogDocumentJobCommand, CatalogDocumentJobDto>
{
    // Completion batches of up to 20 questions each. Three at once keeps a document of 60 questions inside one round of
    // model latency without flooding a rate-limited provider.
    private const int MaxParallelCompletionBatches = 3;

    public async Task<CatalogDocumentJobDto> Handle(CompleteCatalogDocumentJobCommand r, CancellationToken ct)
    {
        await CatalogAuthoringAccess.RequireAsync(db, user, ct);
        var bank = await CatalogAuthoringAccess.BankAsync(db, r.BankType, ct);
        ContentJob job = null!;
        DateTimeOffset? lease = null;
        await db.ExecuteCatalogAuthoringAsync(async token =>
        {
            job = await CatalogDocumentJobs.JobAsync(db, bank.BankId, r.JobId, token, track: true);
            if (job.Status is "Completed" or "Cancelled") return;
            if (job.Status == "Processing" && job.LeaseUntil > DateTimeOffset.UtcNow)
                throw new ConflictException("This document is already being processed.", "CATALOG_JOB_PROCESSING");
            var previous = CatalogDocumentJobs.ReadManifest(job.ResultManifestJson);
            if (!CatalogCompletionPlanner.AnyNeedsCompletion(previous.Proposals))
            {
                var settled = previous.CompletionStatus == "Done" ? "Done" : "NotNeeded";
                if (previous.CompletionStatus != settled)
                {
                    job.ResultManifestJson = CatalogDocumentJobs.Write(previous with { CompletionStatus = settled });
                    job.UpdatedAt = DateTimeOffset.UtcNow;
                    await db.SaveChangesAsync(token);
                }
                return;
            }
            if (previous.CompletionStatus is "Done" or "NotNeeded") return;
            var now = DateTimeOffset.UtcNow;
            lease = new DateTimeOffset(now.Ticks - now.Ticks % 10, TimeSpan.Zero).AddMinutes(5);
            job.LeaseUntil = lease;
            job.Status = "Processing";
            job.ErrorCode = null;
            job.FinishedAt = null;
            job.UpdatedAt = DateTimeOffset.UtcNow;
            await db.SaveChangesAsync(token);
        }, ct);

        if (lease is null) return await CatalogDocumentJobs.DtoAsync(db, job, r.BankType, ct);

        var dto = await CatalogDocumentJobs.DtoAsync(db, job, r.BankType, ct);
        var segmentToDocumentId = dto.Sources
            .SelectMany(d => d.Segments.Select(s => new { s.Id, DocumentId = d.Id }))
            .ToDictionary(x => x.Id, x => x.DocumentId);
        var sourcesByDocumentId = dto.Sources.ToDictionary(
            d => d.Id,
            d => (IReadOnlyList<CatalogGenerationSource>)d.Segments
                .Select(s => new CatalogGenerationSource(s.Id, d.Id, s.Location, s.Text))
                .ToArray());
        var batches = CatalogCompletionPlanner.SelectBatches(
            dto.Manifest.Proposals, segmentToDocumentId, sourcesByDocumentId);
        IReadOnlySet<string>? allowedLevels = dto.Settings.AutoClassify
            ? null
            : dto.Settings.Levels.ToHashSet(StringComparer.Ordinal);

        var completedByItemKey = new Dictionary<string, CatalogCompletionItemResult>(StringComparer.Ordinal);
        var failedItemKeys = new HashSet<string>(StringComparer.Ordinal);
        var anyBatchFailed = false;
        string? errorCode = null;
        var calls = 0;
        var clock = Stopwatch.StartNew();

        // The batches do not depend on each other, so a few run at once instead of one after another. They share one time
        // budget: a batch only starts while enough of it is left, and every request ends when it runs out. A batch that does
        // not finish is reported as failed and can be retried without repeating the batches that did.
        using var gate = new SemaphoreSlim(MaxParallelCompletionBatches);
        using var budgetEnd = CancellationTokenSource.CreateLinkedTokenSource(ct);
        budgetEnd.CancelAfter(CatalogDocumentJobs.GenerationBudget);

        async Task<(CatalogCompletionResult Result, bool Called)> CompleteBatchAsync(CatalogCompletionBatch batch)
        {
            try { await gate.WaitAsync(budgetEnd.Token); }
            catch (OperationCanceledException) { return (Interrupted(), false); }
            try
            {
                if (CatalogDocumentJobs.GenerationBudget - clock.Elapsed < TimeSpan.FromSeconds(5))
                    return (new CatalogCompletionResult("", "", [], "CATALOG_AI_GENERATION_TIMEOUT"), false);
                try
                {
                    return (await completer.CompleteAsync(
                        new CatalogCompletionRequest(batch.DocumentId, batch.Sources, batch.Items), budgetEnd.Token), true);
                }
                catch (OperationCanceledException) { return (Interrupted(), true); }
            }
            finally { gate.Release(); }
        }

        // The budget ending is a timeout; the caller giving up is an interruption.
        CatalogCompletionResult Interrupted() => new("", "", [],
            ct.IsCancellationRequested ? "CATALOG_AI_REQUEST_INTERRUPTED" : "CATALOG_AI_GENERATION_TIMEOUT");

        var outcomes = await Task.WhenAll(batches.Select(CompleteBatchAsync));
        for (var i = 0; i < batches.Count; i++)
        {
            var (result, called) = outcomes[i];
            if (called) calls++;
            if (result.ErrorCode is not null)
            {
                anyBatchFailed = true;
                errorCode ??= result.ErrorCode;
                foreach (var item in batches[i].Items) failedItemKeys.Add(item.ItemKey);
                continue;
            }
            foreach (var item in result.Items) completedByItemKey[item.ItemKey] = item;
        }

        using var finish = new CancellationTokenSource(TimeSpan.FromSeconds(10));
        await db.ExecuteCatalogAuthoringAsync(async token =>
        {
            var fresh = await CatalogDocumentJobs.JobAsync(db, bank.BankId, r.JobId, token);
            if (fresh.Status != "Processing" || fresh.LeaseUntil != lease) return;

            var currentManifest = CatalogDocumentJobs.ReadManifest(fresh.ResultManifestJson);
            var updatedProposals = currentManifest.Proposals
                .Select(p => CatalogCompletionPlanner.ApplyResults(p, completedByItemKey, failedItemKeys, allowedLevels))
                .ToArray();

            job.Status = "Review";
            job.ErrorCode = anyBatchFailed ? errorCode : null;
            job.ResultManifestJson = CatalogDocumentJobs.Write(currentManifest with
            {
                Proposals = updatedProposals,
                AiCalls = currentManifest.AiCalls + calls,
                CompletionStatus = anyBatchFailed ? "Failed" : "Done"
            });
            job.LeaseUntil = null;
            job.FinishedAt = DateTimeOffset.UtcNow;
            job.UpdatedAt = DateTimeOffset.UtcNow;
            await db.SaveChangesAsync(token);
        }, finish.Token);

        return await CatalogDocumentJobs.DtoAsync(db, await CatalogDocumentJobs.JobAsync(db, bank.BankId, r.JobId, finish.Token), r.BankType, finish.Token);
    }
}

public sealed class CancelCatalogDocumentJobHandler(IApplicationDbContext db, ICurrentUserService user)
    : IRequestHandler<CancelCatalogDocumentJobCommand>
{
    public async Task Handle(CancelCatalogDocumentJobCommand r, CancellationToken ct)
    {
        await CatalogAuthoringAccess.RequireAsync(db, user, ct); var bank = await CatalogAuthoringAccess.BankAsync(db, r.BankType, ct);
        await db.ExecuteCatalogAuthoringAsync(async token =>
        {
            var job = await CatalogDocumentJobs.JobAsync(db, bank.BankId, r.JobId, token, true);
            if (job.Status is "Review" or "Completed") throw new ConflictException("This job has already finished.", "CATALOG_JOB_FINISHED");
            var manifest = CatalogDocumentJobs.ReadManifest(job.ResultManifestJson);
            job.Status = manifest.CompletedBatches > 0 ? "Review" : "Cancelled";
            job.LeaseUntil = null; job.FinishedAt = DateTimeOffset.UtcNow; job.UpdatedAt = DateTimeOffset.UtcNow;
            await db.SaveChangesAsync(token);
        }, ct);
    }
}

// Writes one proposal as a draft inside the authoring transaction. The single and the batch save both use it, so they validate
// and store exactly the same way. The caller owns the job row: it writes the returned manifest (once per request) and
// loads the saved entries. An unchanged payload returns the same manifest instance and writes nothing.
internal static class CatalogProposalSaver
{
    internal static async Task<(string SavedId, CatalogDocumentManifest Manifest)> SaveAsync(IApplicationDbContext db,
        AuthenticatedActor actor, CatalogBank bank, BankType bankType, ContentJob job, CatalogDocumentManifest manifest,
        Func<Task<long[]>> sourceIdsAsync, string proposalId, CatalogQuestionInput? question, CatalogSetInput? set, CancellationToken token,
        CatalogSaveContext? context = null)
    {
        context ??= new CatalogSaveContext(bank);
        string savedId;
        var stored = manifest.Proposals.SingleOrDefault(p => p.Proposal.Id == proposalId) ?? throw new NotFoundException("Proposal", proposalId);
        if (stored.Discarded) throw new ConflictException("This proposal was removed from the document run.", "CATALOG_PROPOSAL_DISCARDED");
        var existing = stored.SavedEntryId is null ? null : await CatalogDocumentJobs.EntryAsync(db, bank.Bank, stored.SavedEntryId, token);
        var fingerprint = Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(CatalogDocumentJobs.Write(new { Question = question, Set = set }))));
        if (stored.SavedEntryId is not null && stored.SavedPayloadFingerprint == fingerprint) return (stored.SavedEntryId, manifest);
        var sourceIds = await sourceIdsAsync();
        var references = stored.Proposal.References;
        if (!await context.SegmentInJobSourcesAsync(db, references[0].SegmentId, sourceIds, token))
            throw new ForbiddenAccessException("The proposal source is not part of this job.");
        if (existing is not null && (existing.Item?.ReviewStatus ?? existing.Set!.ReviewStatus) != "Draft")
            throw new ConflictException("Edit approved content from the bank to create a new version.", "CATALOG_VERSION_SEALED");
        var origin = CatalogDocumentJobs.Read<CatalogDocumentSettings>(job.ParametersJson).Mode == "ExtractQuestions" ? "Import" : "AI";
        CatalogQuestionInput Prepare(CatalogQuestionInput q) => q with { BankType = bankType, OriginKind = origin, ContentJobId = job.Id,
            SourceSegmentId = references[0].SegmentId, SupersedesVersionId = null };
        long[] questionIds; long? stimulusId = null;
        if (stored.Proposal.EntryKind == "question" && question is not null && set is null)
        {
            var input = Prepare(question) with { Id = existing?.Item?.Id };
            if (existing is not null) CatalogDraftWriter.CheckRevision(existing.Item!.UpdatedAt, question.ExpectedUpdatedAt);
            var validation = await new CatalogQuestionInputValidator().ValidateAsync(input, token);
            if (!validation.IsValid) throw new Common.Exceptions.ValidationException(validation.Errors);
            if (input.SkillCode is not ("Grammar" or "Vocabulary")) throw new Common.Exceptions.ValidationException("SkillCode", "Use Grammar or Vocabulary for a standalone question.");
            var saved = await CatalogDraftWriter.SaveStandaloneAsync(db, input, actor.Id, token, context); savedId = $"q-{saved.Id}"; questionIds = [saved.Id];
        }
        else if (stored.Proposal.EntryKind == "questionSet" && set is not null && question is null)
        {
            var input = set with { Id = existing?.Set?.Id, SupersedesVersionId = null, BankType = bankType, OriginKind = origin,
                ContentJobId = job.Id, Questions = set.Questions.Select(Prepare).ToArray() };
            if (existing is null && input.Questions.Any(q => q.Id is not null)) throw new Common.Exceptions.ValidationException("Questions", "New proposals cannot overwrite existing questions.");
            var validation = await new SaveCatalogSetValidator().ValidateAsync(new SaveCatalogSetCommand(input), token);
            if (!validation.IsValid) throw new Common.Exceptions.ValidationException(validation.Errors);
            var childIds = new List<long>();
            var saved = await CatalogDraftWriter.SaveSetAsync(db, input, actor.Id, token, context, childIds); savedId = $"set-{saved.Id}";
            questionIds = childIds.ToArray(); stimulusId = saved.StimulusVersionId;
        }
        else throw new Common.Exceptions.ValidationException("Proposal", "The content type differs from the generated proposal.");
        // Nothing was saved for this proposal before, and a proposal never supersedes anything, so the question versions and the
        // passage created above are brand new and cannot have earlier references.
        if (existing is not null)
        {
            var priorRefs = await db.ContentSourceReferences.Where(x => questionIds.Contains(x.QuestionVersionId ?? 0) || x.StimulusVersionId == stimulusId && stimulusId != null).ToArrayAsync(token);
            db.ContentSourceReferences.RemoveRange(priorRefs);
        }
        foreach (var reference in references)
        {
            foreach (var id in questionIds) db.ContentSourceReferences.Add(new ContentSourceReference { QuestionVersionId = id,
                SourceSegmentId = reference.SegmentId, Quote = reference.Quote });
            if (stimulusId is long sid) db.ContentSourceReferences.Add(new ContentSourceReference { StimulusVersionId = sid,
                SourceSegmentId = reference.SegmentId, Quote = reference.Quote });
        }
        return (savedId, manifest with { Proposals = manifest.Proposals.Select(p => p.Proposal.Id == proposalId
            ? p with { SavedEntryId = savedId, SavedPayloadFingerprint = fingerprint } : p).ToArray() });
    }
}

public sealed class SaveCatalogDocumentProposalHandler(IApplicationDbContext db, ICurrentUserService user)
    : IRequestHandler<SaveCatalogDocumentProposalCommand, CatalogEntryDto>
{
    public async Task<CatalogEntryDto> Handle(SaveCatalogDocumentProposalCommand r, CancellationToken ct)
    {
        var actor = await CatalogAuthoringAccess.RequireAsync(db, user, ct); var bank = await CatalogAuthoringAccess.BankAsync(db, r.BankType, ct);
        string savedId = "";
        await db.ExecuteCatalogAuthoringAsync(async token =>
        {
            var job = await CatalogDocumentJobs.JobAsync(db, bank.BankId, r.JobId, token, true);
            if (job.Status is not ("Review" or "Completed")) throw new ConflictException("Wait for the document results before saving.", "CATALOG_JOB_NOT_READY");
            var manifest = CatalogDocumentJobs.ReadManifest(job.ResultManifestJson);
            long[]? sourceIds = null;
            var (id, next) = await CatalogProposalSaver.SaveAsync(db, actor, bank, r.BankType, job, manifest,
                async () => sourceIds ??= await db.ContentJobSources.Where(s => s.ContentJobId == job.Id).Select(s => s.DocumentVersionId).ToArrayAsync(token),
                r.ProposalId, r.Question, r.Set, token);
            savedId = id;
            if (ReferenceEquals(next, manifest)) return;
            job.ResultManifestJson = CatalogDocumentJobs.Write(next);
            job.UpdatedAt = DateTimeOffset.UtcNow; await db.SaveChangesAsync(token);
        }, ct);
        return await CatalogDocumentJobs.EntryAsync(db, bank.Bank, savedId, ct);
    }
}

public sealed class SaveCatalogDocumentProposalsBatchValidator : AbstractValidator<SaveCatalogDocumentProposalsBatchCommand>
{
    public const int MaxItems = 20;

    public SaveCatalogDocumentProposalsBatchValidator()
    {
        RuleFor(x => x.JobId).GreaterThan(0);
        RuleFor(x => x.Items).Must(items => items is { Count: >= 1 and <= MaxItems })
            .WithMessage($"Save between 1 and {MaxItems} proposals per request.");
        RuleFor(x => x.Items).Must(items => items is null || items.All(i => i is not null && !string.IsNullOrWhiteSpace(i.ProposalId) && i.ProposalId.Length <= 100))
            .WithMessage("Every proposal needs an id.");
        RuleFor(x => x.Items).Must(items => items is null || items.Where(i => i is not null).Select(i => i.ProposalId).Distinct(StringComparer.Ordinal).Count() == items.Count)
            .WithMessage("Each proposal can be saved once per request.");
    }
}

// Saves several proposals of one job in a single request: one authorization, one lock, one transaction, one write of the
// manifest of the job and one read-back of every saved entry, instead of repeating all of that per proposal. It is all or
// nothing, so a proposal that cannot be saved fails the request and the caller falls back to saving one at a time to
// find which one.
public sealed class SaveCatalogDocumentProposalsBatchHandler(IApplicationDbContext db, ICurrentUserService user)
    : IRequestHandler<SaveCatalogDocumentProposalsBatchCommand, IReadOnlyList<CatalogProposalSaveResult>>
{
    public async Task<IReadOnlyList<CatalogProposalSaveResult>> Handle(SaveCatalogDocumentProposalsBatchCommand r, CancellationToken ct)
    {
        var actor = await CatalogAuthoringAccess.RequireAsync(db, user, ct); var bank = await CatalogAuthoringAccess.BankAsync(db, r.BankType, ct);
        var saved = new List<(string ProposalId, string EntryId)>();
        await db.ExecuteCatalogAuthoringAsync(async token =>
        {
            saved.Clear();
            var job = await CatalogDocumentJobs.JobAsync(db, bank.BankId, r.JobId, token, true);
            if (job.Status is not ("Review" or "Completed")) throw new ConflictException("Wait for the document results before saving.", "CATALOG_JOB_NOT_READY");
            var manifest = CatalogDocumentJobs.ReadManifest(job.ResultManifestJson);
            var changed = false;
            long[]? sourceIds = null;
            var context = new CatalogSaveContext(bank); // what cannot change under the lock is asked of the database once
            // New standalone questions are written together in a fixed number of round trips; anything else (a set, a
            // proposal saved before) goes through the one-by-one save below, in the same transaction.
            var bulk = r.Items.Where(i => CatalogBulkQuestionSaver.Accepts(manifest, i.ProposalId, i.Question, i.Set)).ToArray();
            IReadOnlyDictionary<string, string> bulkIds = new Dictionary<string, string>();
            if (bulk.Length > 1)
            {
                sourceIds ??= await db.ContentJobSources.Where(s => s.ContentJobId == job.Id).Select(s => s.DocumentVersionId).ToArrayAsync(token);
                (bulkIds, manifest) = await CatalogBulkQuestionSaver.SaveAsync(db, actor, bank, r.BankType, job, manifest, sourceIds,
                    bulk.Select(i => new CatalogBulkQuestionSaver.Item(i.ProposalId, i.Question!)).ToArray(), context, token);
                changed = true;
            }
            foreach (var item in r.Items)
            {
                if (bulkIds.TryGetValue(item.ProposalId, out var bulkId)) { saved.Add((item.ProposalId, bulkId)); continue; }
                var (id, next) = await CatalogProposalSaver.SaveAsync(db, actor, bank, r.BankType, job, manifest,
                    async () => sourceIds ??= await db.ContentJobSources.Where(s => s.ContentJobId == job.Id).Select(s => s.DocumentVersionId).ToArrayAsync(token),
                    item.ProposalId, item.Question, item.Set, token, context);
                saved.Add((item.ProposalId, id));
                if (!ReferenceEquals(next, manifest)) { manifest = next; changed = true; }
            }
            if (!changed) return;
            job.ResultManifestJson = CatalogDocumentJobs.Write(manifest);
            job.UpdatedAt = DateTimeOffset.UtcNow; await db.SaveChangesAsync(token);
        }, ct);

        var now = DateTimeOffset.UtcNow;
        var rows = saved.Select(s => { var (kind, versionId) = CatalogReader.ParseId(s.EntryId); return new DirectoryRow(kind, versionId, versionId, now); }).ToArray();
        var entries = (await CatalogReader.EntriesAsync(db, bank.Bank, rows, ct)).ToDictionary(e => e.Id, StringComparer.Ordinal);
        return saved.Select(s => new CatalogProposalSaveResult(s.ProposalId, entries.GetValueOrDefault(s.EntryId) ?? throw new ConflictException(
            "This saved content was removed from the bank. Start a new document run to create a new draft.", "CATALOG_SAVED_ENTRY_REMOVED"))).ToArray();
    }
}


public sealed class DiscardCatalogDocumentProposalHandler(IApplicationDbContext db, ICurrentUserService user)
    : IRequestHandler<DiscardCatalogDocumentProposalCommand>
{
    public async Task Handle(DiscardCatalogDocumentProposalCommand r, CancellationToken ct)
    {
        await CatalogAuthoringAccess.RequireAsync(db, user, ct);
        var bank = await CatalogAuthoringAccess.BankAsync(db, r.BankType, ct);
        await db.ExecuteCatalogAuthoringAsync(async token =>
        {
            var job = await CatalogDocumentJobs.JobAsync(db, bank.BankId, r.JobId, token, true);
            if (job.Status == "Processing") throw new ConflictException("Wait for document processing to finish.", "CATALOG_JOB_PROCESSING");
            var manifest = CatalogDocumentJobs.ReadManifest(job.ResultManifestJson);
            var proposal = manifest.Proposals.SingleOrDefault(p => p.Proposal.Id == r.ProposalId) ?? throw new NotFoundException("Proposal", r.ProposalId);
            if (proposal.Discarded) return;
            job.ResultManifestJson = CatalogDocumentJobs.Write(manifest with { Proposals = manifest.Proposals.Select(p => p.Proposal.Id == r.ProposalId ? p with { Discarded = true } : p).ToArray() });
            job.UpdatedAt = DateTimeOffset.UtcNow;
            await db.SaveChangesAsync(token);
        }, ct);
    }
}

