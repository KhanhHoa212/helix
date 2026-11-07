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
    int Count, string Instruction, bool AcknowledgePartialSources, string IdempotencyKey);
public sealed record CatalogStoredProposal(CatalogGeneratedProposal Proposal, string? SavedEntryId = null,
    string? SavedPayloadFingerprint = null);
public sealed record CatalogDocumentManifest(string Model, string PromptVersion, bool Partial,
    IReadOnlyList<CatalogStoredProposal> Proposals);
public sealed record CatalogDocumentJobDto(long Id, BankType BankType, string Status, string? ErrorCode,
    DateTimeOffset? LeaseUntil, CatalogDocumentSettings Settings, IReadOnlyList<CatalogDocumentDto> Sources,
    CatalogDocumentManifest Manifest, DateTimeOffset UpdatedAt);
public sealed record UploadCatalogDocumentCommand(BankType BankType, Stream Content, string FileName, long Length) : IRequest<CatalogDocumentDto>;
public sealed record StartCatalogDocumentJobCommand(BankType BankType, CatalogDocumentSettings Settings) : IRequest<CatalogDocumentJobDto>;
public sealed record GetCatalogDocumentJobQuery(BankType BankType, long JobId) : IRequest<CatalogDocumentJobDto>;
public sealed record RunCatalogDocumentJobCommand(BankType BankType, long JobId) : IRequest<CatalogDocumentJobDto>;
public sealed record CancelCatalogDocumentJobCommand(BankType BankType, long JobId) : IRequest;
public sealed record SaveCatalogDocumentProposalCommand(BankType BankType, long JobId, string ProposalId,
    CatalogQuestionInput? Question, CatalogSetInput? Set) : IRequest<CatalogEntryDto>;

public sealed class StartCatalogDocumentJobValidator : AbstractValidator<StartCatalogDocumentJobCommand>
{
    public StartCatalogDocumentJobValidator()
    {
        RuleFor(x=>x.Settings).NotNull();
        When(x=>x.Settings is not null,()=>
        {
        RuleFor(x => x.Settings.Mode).Must(x => x is "ExtractQuestions" or "GenerateQuestions");
        RuleFor(x => x.Settings.DocumentIds).Cascade(CascadeMode.Stop).NotNull().Must(x => x.Length is >= 1 and <= 5 && x.All(id => id > 0) && x.Distinct().Count() == x.Length);
        RuleFor(x => x.Settings.Skills).Cascade(CascadeMode.Stop).NotNull().Must(x => x.Length is >= 1 and <= 4 && x.All(s => s is "Grammar" or "Vocabulary" or "Reading" or "Listening"));
        RuleFor(x => x.Settings.Levels).Cascade(CascadeMode.Stop).NotNull().Must(x => x.Length is >= 1 and <= 7 && x.All(s => s is "PreA1" or "A1" or "A2" or "B1" or "B2" or "C1" or "C2"));
        RuleFor(x => x.Settings.Count).InclusiveBetween(1, 20);
        RuleFor(x => x.Settings.Instruction).NotNull().MaximumLength(1000);
        RuleFor(x => x.Settings.IdempotencyKey).NotEmpty().MaximumLength(100);
        });
    }
}

internal static class CatalogDocumentJobs
{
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
            if (await db.SourceSegments.Where(s => r.Settings.DocumentIds.Contains(s.DocumentVersionId)).SumAsync(s => s.ExtractedText.Length, token) > 80000)
                throw new ConflictException("Select fewer documents or split the source into smaller parts.", "CATALOG_JOB_TEXT_LIMIT");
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
            if (job.Status is "Review" or "Completed" or "Cancelled") return;
            if (job.Status == "Processing" && job.LeaseUntil > DateTimeOffset.UtcNow)
                throw new ConflictException("This document is already being processed.", "CATALOG_JOB_PROCESSING");
            var now = DateTimeOffset.UtcNow; lease = new DateTimeOffset(now.Ticks - now.Ticks % 10, TimeSpan.Zero).AddMinutes(5); job.LeaseUntil = lease; job.Status = "Processing"; job.ErrorCode = null;
            job.FinishedAt = null; job.UpdatedAt = DateTimeOffset.UtcNow; await db.SaveChangesAsync(token);
        }, ct);
        if (lease is null) return await CatalogDocumentJobs.DtoAsync(db, job, r.BankType, ct);
        var dto = await CatalogDocumentJobs.DtoAsync(db, job, r.BankType, ct);
        var settings = dto.Settings;
        var sources = dto.Sources.SelectMany(d => d.Segments.Select(s => new CatalogGenerationSource(s.Id, d.Id, s.Location, s.Text))).ToArray();
        var lookups = await CatalogReader.LookupsAsync(db, ct);
        CatalogGenerationResult generated;
        try
        {
            generated = await generator.GenerateAsync(new(settings.Mode, settings.Skills, settings.Levels, settings.Count,
                settings.Instruction, lookups, sources), ct);
        }
        catch (OperationCanceledException) { generated = new("", "", [], true, "CATALOG_AI_REQUEST_INTERRUPTED"); }
        var accepted = new List<CatalogStoredProposal>(); var totalQuestions = 0;
        if (generated.ErrorCode is null)
        {
            foreach (var proposal in generated.Proposals.Take(settings.Count))
            {
                if (!ValidProposal(proposal, settings, sources, lookups)) continue;
                var questions = proposal.Question is not null ? [proposal.Question] : proposal.Set!.Questions;
                if (totalQuestions + questions.Length > 40) break;
                totalQuestions += questions.Length;
                var reviewed = proposal;
                if (settings.Mode == "ExtractQuestions")
                {
                    var evidence = proposal.AnswerEvidenceQuote;
                    var hasSourceKey = evidence is { Length: > 0 } && Regex.IsMatch(evidence, @"\b(answers?|key|correct)\b", RegexOptions.IgnoreCase) &&
                        sources.Any(s => CatalogDocumentJobs.Normalize(s.Text).Contains(CatalogDocumentJobs.Normalize(evidence), StringComparison.Ordinal));
                    CatalogQuestionInput Extract(CatalogQuestionInput q) => q with { Explanation = new(""),
                        Options = q.Options.Select(o => o with { IsCorrect = hasSourceKey && o.IsCorrect }).ToArray() };
                    reviewed = proposal with { Question = proposal.Question is null ? null : Extract(proposal.Question),
                        Set = proposal.Set is null ? null : proposal.Set with { Questions = proposal.Set.Questions.Select(Extract).ToArray() },
                        Warnings = proposal.Warnings.Append(hasSourceKey ? "SOURCE_ANSWER_REVIEW_REQUIRED" : "MISSING_SOURCE_ANSWER").Append("EXPLANATION_REVIEW_REQUIRED").ToArray() };
                }
                if (reviewed.Set?.SkillCode == "Listening") reviewed = reviewed with { Warnings = reviewed.Warnings.Append("AUDIO_REQUIRED").ToArray() };
                accepted.Add(new(reviewed with { Id = $"p{accepted.Count + 1}" }));
            }
        }
        // Complete with a bounded independent token: disconnected clients must not leave a false processing state.
        using var finish = new CancellationTokenSource(TimeSpan.FromSeconds(10));
        await db.ExecuteCatalogAuthoringAsync(async token =>
        {
            var fresh = await CatalogDocumentJobs.JobAsync(db, bank.BankId, r.JobId, token);
            if (fresh.Status != "Processing" || fresh.LeaseUntil != lease) return; // cancelled or claimed by a later retry
            job.Status = generated.ErrorCode is null ? "Review" : "Failed"; job.ErrorCode = generated.ErrorCode;
            job.ResultManifestJson = CatalogDocumentJobs.Write(new CatalogDocumentManifest(generated.Model, generated.PromptVersion,
                generated.Partial || accepted.Count != generated.Proposals.Count, accepted));
            job.LeaseUntil = null; job.FinishedAt = DateTimeOffset.UtcNow; job.UpdatedAt = DateTimeOffset.UtcNow;
            await db.SaveChangesAsync(token);
        }, finish.Token);
        return await CatalogDocumentJobs.DtoAsync(db, await CatalogDocumentJobs.JobAsync(db, bank.BankId, r.JobId, finish.Token), r.BankType, finish.Token);
    }

    private static bool ValidProposal(CatalogGeneratedProposal p, CatalogDocumentSettings settings, CatalogGenerationSource[] sources, CatalogLookupDto lookups)
    {
        if (p is null || p.References is null || p.References.Count == 0 || p.References.Count > 20 || p.Warnings is null || p.Warnings.Any(w=>w is null)) return false;
        if (p.References.Any(r => r is null || string.IsNullOrWhiteSpace(r.Quote) || !sources.Any(s => s.SegmentId == r.SegmentId &&
            CatalogDocumentJobs.Normalize(s.Text).Contains(CatalogDocumentJobs.Normalize(r.Quote), StringComparison.Ordinal)))) return false;
        var questions = p.EntryKind == "question" && p.Question is not null && p.Set is null ? [p.Question]
            : p.EntryKind == "questionSet" && p.Set is not null && p.Question is null ? p.Set.Questions : null;
        if (questions is null || questions.Length is < 1 or > 20) return false;
        if (p.Set is not null && (p.Set.Stimulus is null || p.Set.Questions is null || p.Set.Title is null || p.Set.Title.Length>300 || p.Set.SkillCode is not ("Reading" or "Listening") || !lookups.Skills.Any(s=>s.SkillCode==p.Set.SkillCode && s.SkillAreaId==p.Set.SkillAreaId) || p.Set.Stimulus.Kind != p.Set.SkillCode ||
            p.Set.Questions.Any(q => q is null || q.SkillCode != p.Set.SkillCode) || p.Set.Stimulus.AudioStorageKey is not null)) return false;
        if (p.Question is not null && p.Question.SkillCode is not ("Grammar" or "Vocabulary")) return false;
        var allText = CatalogDocumentJobs.Normalize(string.Join("\n", sources.Select(s => s.Text)));
        var objectives = Flatten(lookups.Objectives).ToDictionary(o=>o.Id);
        foreach (var q in questions)
        {
            if (q is null || q.Type is not (QuestionType.SingleChoice or QuestionType.MultipleChoice) || !settings.Skills.Contains(q.SkillCode) || (q.TargetCefr is not null && !settings.Levels.Contains(q.TargetCefr)) ||
                q.Id is not null || q.SupersedesVersionId is not null || q.Options is null || q.Explanation is null ||
                q.Options.Length is < 2 or > 8 || string.IsNullOrWhiteSpace(q.Prompt) || q.Prompt.Length > 20000 ||
                q.Options.Any(o => o is null || string.IsNullOrWhiteSpace(o.OptionKey) || o.Content is null || o.Content.Length > 10000)) return false;
            if (!lookups.Skills.Any(s=>s.SkillCode==q.SkillCode && s.SkillAreaId==q.SkillAreaId) ||
                q.MaxPoints is <=0 or >1000 || q.Options.Select(o=>o.OptionKey).Distinct(StringComparer.Ordinal).Count()!=q.Options.Length ||
                q.SecondaryObjectiveIds is null || q.TopicIds is null || q.SecondaryObjectiveIds.Length>20 || q.TopicIds.Length>20 ||
                q.Explanation.Rationale is null || q.Explanation.Rationale.Length>20000) return false;
            var objectiveIds=q.PrimaryObjectiveId is long primary ? q.SecondaryObjectiveIds.Append(primary) : q.SecondaryObjectiveIds;
            if (objectiveIds.Any(id=>!objectives.TryGetValue(id,out var objective) || !objective.IsActive || objective.SkillAreaId!=q.SkillAreaId) ||
                q.TopicIds.Any(id=>!lookups.Topics.Any(t=>t.Id==id && t.IsActive))) return false;
            if (settings.Mode == "ExtractQuestions" && (!allText.Contains(CatalogDocumentJobs.Normalize(q.Prompt), StringComparison.Ordinal) ||
                q.Options.Any(o => !allText.Contains(CatalogDocumentJobs.Normalize(o.Content), StringComparison.Ordinal)))) return false;
        }
        if (settings.Mode == "ExtractQuestions" && p.Set?.Stimulus.Text is { Length: > 0 } passage &&
            !allText.Contains(CatalogDocumentJobs.Normalize(passage), StringComparison.Ordinal)) return false;
        return true;
    }
    private static IEnumerable<CatalogObjectiveDto> Flatten(IEnumerable<CatalogObjectiveDto> objectives)
    {
        foreach(var objective in objectives)
        {
            yield return objective;
            foreach(var child in Flatten(objective.Children ?? [])) yield return child;
        }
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
            job.Status = "Cancelled"; job.LeaseUntil = null; job.FinishedAt = DateTimeOffset.UtcNow;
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

