using System.Diagnostics;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Text.RegularExpressions;
using FluentValidation;
using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Responses;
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
    int AiCalls = 0, int GeneratedProposals = 0, int RejectedProposals = 0, IReadOnlyDictionary<string, int>? RejectionReasons = null)
{
    public bool HasMoreSources => ProcessedSegments < TotalSegments;
}
public sealed record CatalogDocumentJobDto(long Id, BankType BankType, string Status, string? ErrorCode,
    DateTimeOffset? LeaseUntil, CatalogDocumentSettings Settings, IReadOnlyList<CatalogDocumentDto> Sources,
    CatalogDocumentManifest Manifest, DateTimeOffset UpdatedAt);
public sealed record UploadCatalogDocumentCommand(BankType BankType, Stream Content, string FileName, long Length) : IRequest<CatalogDocumentDto>;
public sealed record StartCatalogDocumentJobCommand(BankType BankType, CatalogDocumentSettings Settings) : IRequest<CatalogDocumentJobDto>;
public sealed record GetCatalogDocumentJobQuery(BankType BankType, long JobId) : IRequest<CatalogDocumentJobDto>;
public sealed record RunCatalogDocumentJobCommand(BankType BankType, long JobId, int? ExpectedCompletedBatches = null) : IRequest<CatalogDocumentJobDto>;
public sealed record CancelCatalogDocumentJobCommand(BankType BankType, long JobId) : IRequest;
public sealed record SaveCatalogDocumentProposalCommand(BankType BankType, long JobId, string ProposalId,
    CatalogQuestionInput? Question, CatalogSetInput? Set) : IRequest<CatalogEntryDto>;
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
    internal static string NormalizeForMatch(string text)
    {
        var folded = text.Normalize(NormalizationForm.FormKC);
        var builder = new StringBuilder(folded.Length);
        foreach (var ch in folded)
            if (char.IsLetterOrDigit(ch)) builder.Append(char.ToLowerInvariant(ch));
        return builder.ToString();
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
            job.ResultManifestJson == "{}" ? Empty : Read<CatalogDocumentManifest>(job.ResultManifestJson), job.UpdatedAt);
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
            var previous = job.ResultManifestJson == "{}" ? CatalogDocumentJobs.Empty : CatalogDocumentJobs.Read<CatalogDocumentManifest>(job.ResultManifestJson);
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
        string model = "", promptVersion = ""; string? errorCode = null;
        var anyPartial = false; var generatedCount = 0; var calls = 0;
        var clock = Stopwatch.StartNew();
        // Count is a target number of questions. One AI request is kept small enough to finish in time, so a
        // short result is topped up with further requests while there is time left and each one makes progress.
        for (var attempt = 0; attempt < CatalogDocumentJobs.MaxGenerationCalls && totalQuestions < settings.Count; attempt++)
        {
            var left = CatalogDocumentJobs.GenerationBudget - clock.Elapsed;
            if (attempt > 0 && left < CatalogDocumentJobs.MinimumFollowUp) break;
            var wanted = settings.Count - totalQuestions;
            var ask = Math.Min(wanted, CatalogDocumentJobs.QuestionsPerCall);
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
            var candidateFingerprints = generated.Proposals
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

            foreach (var rawProposal in generated.Proposals)
            {
                // A reading/listening set is kept whole, so the total may pass the target by at most one set.
                if (totalQuestions >= settings.Count) { Reject("COUNT_LIMIT"); continue; }
                var proposal = SanitizeProposalDetailLabel(rawProposal, existingLabelKeysBySkillId);
                var reason = ProposalRejection(proposal, settings, sources, lookups);
                if (reason is not null) { Reject(reason); continue; }
                if (!seen.Add(ProposalKey(proposal))) { Reject("DUPLICATE"); continue; }
                var questions = proposal.Question is not null ? [proposal.Question] : proposal.Set!.Questions;
                if (totalQuestions + questions.Length > CatalogDocumentJobs.MaxQuestionsPerRun) { Reject("COUNT_LIMIT"); continue; }
                totalQuestions += questions.Length;
                var reviewed = proposal;
                if (settings.Mode == "ExtractQuestions")
                {
                    var evidence = proposal.AnswerEvidenceQuote;
                    var hasSourceKey = evidence is { Length: > 0 } && Regex.IsMatch(evidence, @"\b(answers?|key|correct)\b", RegexOptions.IgnoreCase) &&
                        CatalogDocumentJobs.NormalizeForMatch(evidence) is { Length: >= 3 } normalizedEvidence &&
                        sources.Any(s => CatalogDocumentJobs.NormalizeForMatch(s.Text).Contains(normalizedEvidence, StringComparison.Ordinal));
                    CatalogQuestionInput Extract(CatalogQuestionInput q) => q with { Explanation = new(""),
                        Options = q.Options.Select(o => o with { IsCorrect = hasSourceKey && o.IsCorrect }).ToArray() };
                    reviewed = proposal with { Question = proposal.Question is null ? null : Extract(proposal.Question),
                        Set = proposal.Set is null ? null : proposal.Set with { Questions = proposal.Set.Questions.Select(Extract).ToArray() },
                        Warnings = proposal.Warnings.Append(hasSourceKey ? "SOURCE_ANSWER_REVIEW_REQUIRED" : "MISSING_SOURCE_ANSWER").Append("EXPLANATION_REVIEW_REQUIRED").ToArray() };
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
                alreadyProposed.AddRange(CatalogDocumentJobs.Stems(proposal));
            }
            if (accepted.Count == acceptedBefore) break; // No progress: asking again would only repeat the result.
            // Ask again only when this request was deliberately capped or the model said it had more to give.
            if (!(ask < wanted || generated.Partial)) break;
        }
        var rejectedTotal = rejections.Where(x => x.Key != "COUNT_LIMIT").Sum(x => x.Value);
        var reasons = new Dictionary<string, int>(previousManifest.RejectionReasons ?? new Dictionary<string, int>(), StringComparer.Ordinal);
        foreach (var (reason, count) in rejections) reasons[reason] = reasons.GetValueOrDefault(reason) + count;
        var partial = previousManifest.Partial || anyPartial || rejectedTotal > 0 || totalQuestions < settings.Count;
        // Complete with a bounded independent token: disconnected clients must not leave a false processing state.
        using var finish = new CancellationTokenSource(TimeSpan.FromSeconds(10));
        await db.ExecuteCatalogAuthoringAsync(async token =>
        {
            var fresh = await CatalogDocumentJobs.JobAsync(db, bank.BankId, r.JobId, token);
            if (fresh.Status != "Processing" || fresh.LeaseUntil != lease) return; // cancelled or claimed by a later retry
            job.Status = errorCode is null ? "Review" : "Failed"; job.ErrorCode = errorCode;
            job.ResultManifestJson = errorCode is not null ? CatalogDocumentJobs.Write(previousManifest)
                : CatalogDocumentJobs.Write(new CatalogDocumentManifest(model, promptVersion, partial,
                    previousManifest.Proposals.Concat(accepted).ToArray(), previousManifest.ProcessedSegments + sources.Length,
                    allSources.Length, previousManifest.CompletedBatches + 1, previousManifest.AiCalls + calls,
                    previousManifest.GeneratedProposals + generatedCount, previousManifest.RejectedProposals + rejectedTotal, reasons));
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

    // Returns why a proposal cannot be shown to the Coordinator, or null when it is acceptable. The reason codes are
    // stored in the job so the user can see what was dropped instead of an unexplained short result.
    private static string? ProposalRejection(CatalogGeneratedProposal p, CatalogDocumentSettings settings, CatalogGenerationSource[] sources, CatalogLookupDto lookups)
    {
        const string Shape = "SHAPE_INVALID", Quote = "QUOTE_NOT_IN_SOURCE", Skill = "SKILL_NOT_SELECTED", Level = "LEVEL_NOT_SELECTED",
            SkillInvalid = "SKILL_INVALID", Options = "OPTIONS_INVALID", Verbatim = "NOT_VERBATIM";
        if (p is null || p.References is null || p.References.Count == 0 || p.References.Count > 20 || p.Warnings is null || p.Warnings.Any(w=>w is null)) return Shape;
        if (p.References.Any(r => r is null || string.IsNullOrWhiteSpace(r.Quote))) return Shape;
        // Evidence must still come from the cited segment, but case, spacing, quote styles and blanks are ignored.
        foreach (var reference in p.References)
        {
            var quote = CatalogDocumentJobs.NormalizeForMatch(reference.Quote);
            if (quote.Length < 3 || !sources.Any(s => s.SegmentId == reference.SegmentId &&
                CatalogDocumentJobs.NormalizeForMatch(s.Text).Contains(quote, StringComparison.Ordinal))) return Quote;
        }
        var questions = p.EntryKind == "question" && p.Question is not null && p.Set is null ? [p.Question]
            : p.EntryKind == "questionSet" && p.Set is not null && p.Question is null ? p.Set.Questions : null;
        if (questions is null || questions.Length is < 1 or > 20) return Shape;
        if (p.Set is not null)
        {
            if (p.Set.Stimulus is null || p.Set.Questions is null || p.Set.Title is null || p.Set.Title.Length > 300 ||
                p.Set.SkillCode is not ("Reading" or "Listening")) return Shape;
            if (!lookups.Skills.Any(s => s.SkillCode == p.Set.SkillCode && s.SkillAreaId == p.Set.SkillAreaId)) return SkillInvalid;
            if (p.Set.Stimulus.Kind != p.Set.SkillCode || p.Set.Questions.Any(q => q is null || q.SkillCode != p.Set.SkillCode) ||
                p.Set.Stimulus.AudioStorageKey is not null) return Shape;
        }
        if (p.Question is not null && p.Question.SkillCode is not ("Grammar" or "Vocabulary")) return Shape;
        var allText = CatalogDocumentJobs.NormalizeForMatch(string.Join("\n", sources.Select(s => s.Text)));
        var allowedSkills = settings.AutoClassify ? CatalogDocumentJobs.Skills : settings.Skills;
        var allowedLevels = settings.AutoClassify ? CatalogDocumentJobs.Levels : settings.Levels;
        foreach (var q in questions)
        {
            if (q is null) return Shape;
            if (q.Type is not (QuestionType.SingleChoice or QuestionType.MultipleChoice)) return Options;
            if (!allowedSkills.Contains(q.SkillCode)) return Skill;
            if (q.TargetCefr is not null && !allowedLevels.Contains(q.TargetCefr)) return Level;
            if (q.Id is not null || q.SupersedesVersionId is not null || q.Options is null || q.Explanation is null) return Shape;
            if (q.Options.Length is < 2 or > 8 || string.IsNullOrWhiteSpace(q.Prompt) || q.Prompt.Length > 20000 ||
                q.Options.Any(o => o is null || string.IsNullOrWhiteSpace(o.OptionKey) || o.Content is null || o.Content.Length > 10000)) return Options;
            if (!lookups.Skills.Any(s=>s.SkillCode==q.SkillCode && s.SkillAreaId==q.SkillAreaId)) return SkillInvalid;
            if (q.MaxPoints is <=0 or >1000 || q.Options.Select(o=>o.OptionKey).Distinct(StringComparer.Ordinal).Count()!=q.Options.Length) return Options;
            if (q.Explanation.Rationale is null || q.Explanation.Rationale.Length>20000) return Shape;
            if (settings.Mode == "ExtractQuestions" && (!allText.Contains(CatalogDocumentJobs.NormalizeForMatch(q.Prompt), StringComparison.Ordinal) ||
                q.Options.Any(o => !allText.Contains(CatalogDocumentJobs.NormalizeForMatch(o.Content), StringComparison.Ordinal)))) return Verbatim;
        }
        if (settings.Mode == "ExtractQuestions" && p.Set?.Stimulus.Text is { Length: > 0 } passage &&
            !allText.Contains(CatalogDocumentJobs.NormalizeForMatch(passage), StringComparison.Ordinal)) return Verbatim;
        return null;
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
            var manifest = job.ResultManifestJson == "{}" ? CatalogDocumentJobs.Empty : CatalogDocumentJobs.Read<CatalogDocumentManifest>(job.ResultManifestJson);
            job.Status = manifest.CompletedBatches > 0 ? "Review" : "Cancelled";
            job.LeaseUntil = null; job.FinishedAt = DateTimeOffset.UtcNow; job.UpdatedAt = DateTimeOffset.UtcNow;
            await db.SaveChangesAsync(token);
        }, ct);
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
            var manifest = CatalogDocumentJobs.Read<CatalogDocumentManifest>(job.ResultManifestJson);
            var stored = manifest.Proposals.SingleOrDefault(p => p.Proposal.Id == r.ProposalId) ?? throw new NotFoundException("Proposal", r.ProposalId);
            if (stored.Discarded) throw new ConflictException("This proposal was removed from the document run.", "CATALOG_PROPOSAL_DISCARDED");
            var existing = stored.SavedEntryId is null ? null : await CatalogDocumentJobs.EntryAsync(db, bank.Bank, stored.SavedEntryId, token);
            var fingerprint = Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(CatalogDocumentJobs.Write(new { r.Question, r.Set }))));
            if (stored.SavedEntryId is not null && stored.SavedPayloadFingerprint == fingerprint) { savedId = stored.SavedEntryId; return; }
            var sourceIds = await db.ContentJobSources.Where(s => s.ContentJobId == job.Id).Select(s => s.DocumentVersionId).ToArrayAsync(token);
            var references = stored.Proposal.References;
            if (!await db.SourceSegments.AnyAsync(s => s.Id == references[0].SegmentId && sourceIds.Contains(s.DocumentVersionId), token))
                throw new ForbiddenAccessException("The proposal source is not part of this job.");
            if (existing is not null && (existing.Item?.ReviewStatus ?? existing.Set!.ReviewStatus) != "Draft")
                throw new ConflictException("Edit approved content from the bank to create a new version.", "CATALOG_VERSION_SEALED");
            var origin = CatalogDocumentJobs.Read<CatalogDocumentSettings>(job.ParametersJson).Mode == "ExtractQuestions" ? "Import" : "AI";
            CatalogQuestionInput Prepare(CatalogQuestionInput q) => q with { BankType = r.BankType, OriginKind = origin, ContentJobId = job.Id,
                SourceSegmentId = references[0].SegmentId, SupersedesVersionId = null };
            long[] questionIds; long? stimulusId = null;
            if (stored.Proposal.EntryKind == "question" && r.Question is not null && r.Set is null)
            {
                var input = Prepare(r.Question) with { Id = existing?.Item?.Id };
                if (existing is not null) CatalogDraftWriter.CheckRevision(existing.Item!.UpdatedAt, r.Question.ExpectedUpdatedAt);
                var validation = await new CatalogQuestionInputValidator().ValidateAsync(input, token);
                if (!validation.IsValid) throw new Common.Exceptions.ValidationException(validation.Errors);
                if (input.SkillCode is not ("Grammar" or "Vocabulary")) throw new Common.Exceptions.ValidationException("SkillCode", "Use Grammar or Vocabulary for a standalone question.");
                var saved = await CatalogDraftWriter.SaveStandaloneAsync(db, input, actor.Id, token); savedId = $"q-{saved.Id}"; questionIds = [saved.Id];
            }
            else if (stored.Proposal.EntryKind == "questionSet" && r.Set is not null && r.Question is null)
            {
                var input = r.Set with { Id = existing?.Set?.Id, SupersedesVersionId = null, BankType = r.BankType, OriginKind = origin,
                    ContentJobId = job.Id, Questions = r.Set.Questions.Select(Prepare).ToArray() };
                if (existing is null && input.Questions.Any(q => q.Id is not null)) throw new Common.Exceptions.ValidationException("Questions", "New proposals cannot overwrite existing questions.");
                var validation = await new SaveCatalogSetValidator().ValidateAsync(new SaveCatalogSetCommand(input), token);
                if (!validation.IsValid) throw new Common.Exceptions.ValidationException(validation.Errors);
                var saved = await CatalogDraftWriter.SaveSetAsync(db, input, actor.Id, token); savedId = $"set-{saved.Id}";
                questionIds = await db.QuestionSetItems.Where(i => i.SetVersionId == saved.Id).Select(i => i.QuestionVersionId).ToArrayAsync(token); stimulusId = saved.StimulusVersionId;
            }
            else throw new Common.Exceptions.ValidationException("Proposal", "The content type differs from the generated proposal.");
            var priorRefs = await db.ContentSourceReferences.Where(x => questionIds.Contains(x.QuestionVersionId ?? 0) || x.StimulusVersionId == stimulusId && stimulusId != null).ToArrayAsync(token);
            db.ContentSourceReferences.RemoveRange(priorRefs);
            foreach (var reference in references)
            {
                foreach (var id in questionIds) db.ContentSourceReferences.Add(new ContentSourceReference { QuestionVersionId = id,
                    SourceSegmentId = reference.SegmentId, Quote = reference.Quote });
                if (stimulusId is long sid) db.ContentSourceReferences.Add(new ContentSourceReference { StimulusVersionId = sid,
                    SourceSegmentId = reference.SegmentId, Quote = reference.Quote });
            }
            job.ResultManifestJson = CatalogDocumentJobs.Write(manifest with { Proposals = manifest.Proposals.Select(p => p.Proposal.Id == r.ProposalId
                ? p with { SavedEntryId = savedId, SavedPayloadFingerprint = fingerprint } : p).ToArray() });
            job.UpdatedAt = DateTimeOffset.UtcNow; await db.SaveChangesAsync(token);
        }, ct);
        return await CatalogDocumentJobs.EntryAsync(db, bank.Bank, savedId, ct);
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
            var manifest = job.ResultManifestJson == "{}" ? CatalogDocumentJobs.Empty : CatalogDocumentJobs.Read<CatalogDocumentManifest>(job.ResultManifestJson);
            var proposal = manifest.Proposals.SingleOrDefault(p => p.Proposal.Id == r.ProposalId) ?? throw new NotFoundException("Proposal", r.ProposalId);
            if (proposal.Discarded) return;
            job.ResultManifestJson = CatalogDocumentJobs.Write(manifest with { Proposals = manifest.Proposals.Select(p => p.Proposal.Id == r.ProposalId ? p with { Discarded = true } : p).ToArray() });
            job.UpdatedAt = DateTimeOffset.UtcNow;
            await db.SaveChangesAsync(token);
        }, ct);
    }
}

