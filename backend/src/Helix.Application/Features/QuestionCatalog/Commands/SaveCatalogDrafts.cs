using System.Text.Json;
using FluentValidation;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.QuestionCatalog.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.QuestionCatalog.Commands;

public sealed record SaveCatalogQuestionCommand(CatalogQuestionInput Draft) : IRequest<CatalogMutationResult>;
public sealed record SaveCatalogSetCommand(CatalogSetInput Draft) : IRequest<CatalogMutationResult>;

public sealed class CatalogQuestionInputValidator : AbstractValidator<CatalogQuestionInput>
{
    public CatalogQuestionInputValidator()
    {
        RuleFor(x => x.BankType).Must(x => x is BankType.Placement or BankType.Practice);
        RuleFor(x => x.SkillCode).Must(x => x is "Grammar" or "Vocabulary" or "Reading" or "Listening");
        RuleFor(x => x.Prompt).NotNull().MaximumLength(20000);
        RuleFor(x => x.Options).Cascade(CascadeMode.Stop).NotNull().Must(x => x.Length <= 8);
        RuleForEach(x => x.Options).NotNull().ChildRules(option =>
        {
            option.RuleFor(x => x.OptionKey).NotEmpty().MaximumLength(64);
            option.RuleFor(x => x.Content).NotNull().MaximumLength(10000);
        });
        RuleFor(x => x.Options).Must(options => options is null || options.Any(o=>o is null) || options.Select(x => x.OptionKey).Distinct(StringComparer.Ordinal).Count() == options.Length)
            .WithMessage("Option keys must be unique.");
        RuleFor(x => x.MaxPoints).GreaterThan(0).LessThanOrEqualTo(1000);
        RuleFor(x => x.Type).IsInEnum();
        RuleFor(x => x.OriginKind).Must(x => x is "Manual" or "AI" or "Import");
        RuleFor(x => x.DetailLabel).Custom(CatalogDetailLabelValidation.Validate);
        RuleFor(x => x.Explanation).NotNull();
        RuleFor(x => x.Explanation.Rationale).MaximumLength(20000).When(x=>x.Explanation is not null);
    }
}

public sealed class SaveCatalogQuestionValidator : AbstractValidator<SaveCatalogQuestionCommand>
{
    public SaveCatalogQuestionValidator()
    {
        RuleFor(x => x.Draft).NotNull().SetValidator(new CatalogQuestionInputValidator());
        RuleFor(x => x.Draft.SkillCode).Must(x => x is "Grammar" or "Vocabulary").When(x=>x.Draft is not null);
    }
}
public sealed class SaveCatalogSetValidator : AbstractValidator<SaveCatalogSetCommand>
{
    public SaveCatalogSetValidator()
    {
        RuleFor(x => x.Draft).NotNull();
        When(x=>x.Draft is not null,()=>
        {
        RuleFor(x => x.Draft.BankType).Must(x => x is BankType.Placement or BankType.Practice);
        RuleFor(x => x.Draft.Title).NotNull().MaximumLength(300);
        RuleFor(x => x.Draft.SkillCode).Must(x => x is "Reading" or "Listening");
        RuleFor(x => x.Draft.Stimulus).NotNull();
        When(x=>x.Draft.Stimulus is not null,()=>
        {
            RuleFor(x => x.Draft.Stimulus.Title).NotNull().MaximumLength(300);
            RuleFor(x => x.Draft.Stimulus.Text).MaximumLength(200000);
            RuleFor(x => x.Draft.Stimulus.Transcript).MaximumLength(100000);
            RuleFor(x => x.Draft.Stimulus.AllowedPlays).InclusiveBetween(0, 20);
            RuleFor(x => x.Draft.Stimulus.DurationSeconds)
                .GreaterThan(0).LessThanOrEqualTo(CatalogStimulusInput.MaximumDurationSeconds)
                .When(x => x.Draft.Stimulus.DurationSeconds.HasValue);
        });
        RuleFor(x => x.Draft.Questions).Cascade(CascadeMode.Stop).NotNull().Must(x => x.Length is >= 1 and <= 100);
        RuleForEach(x => x.Draft.Questions).NotNull().SetValidator(new CatalogQuestionInputValidator());
        });
    }
}

public sealed class SaveCatalogQuestionHandler(IApplicationDbContext db, ICurrentUserService user)
    : IRequestHandler<SaveCatalogQuestionCommand, CatalogMutationResult>
{
    public async Task<CatalogMutationResult> Handle(SaveCatalogQuestionCommand request, CancellationToken token)
    {
        var actor = await CatalogAuthoringAccess.RequireAsync(db, user, token);
        QuestionContentVersion saved = null!;
        DateTimeOffset storedRevision = default;
        await db.ExecuteCatalogAuthoringAsync(async ct =>
        {
            saved = await CatalogDraftWriter.SaveStandaloneAsync(db, request.Draft, actor.Id, ct);
            storedRevision = await db.QuestionContentVersions.AsNoTracking().Where(q=>q.Id==saved.Id).Select(q=>q.UpdatedAt).SingleAsync(ct);
        }, token);
        return new($"q-{saved.Id}", saved.Id, storedRevision);
    }
}

public sealed class SaveCatalogSetHandler(IApplicationDbContext db, ICurrentUserService user)
    : IRequestHandler<SaveCatalogSetCommand, CatalogMutationResult>
{
    public async Task<CatalogMutationResult> Handle(SaveCatalogSetCommand request, CancellationToken token)
    {
        var actor = await CatalogAuthoringAccess.RequireAsync(db, user, token);
        QuestionSetVersion saved = null!;
        DateTimeOffset storedRevision = default;
        await db.ExecuteCatalogAuthoringAsync(async ct =>
        {
            saved = await CatalogDraftWriter.SaveSetAsync(db, request.Draft, actor.Id, ct);
            storedRevision = await db.QuestionSetVersions.AsNoTracking().Where(q=>q.Id==saved.Id).Select(q=>q.UpdatedAt).SingleAsync(ct);
        }, token);
        return new($"set-{saved.Id}", saved.Id, storedRevision);
    }
}

internal static class CatalogDraftWriter
{

    internal static async Task<QuestionContentVersion> SaveStandaloneAsync(IApplicationDbContext db, CatalogQuestionInput input, long actorId, CancellationToken ct)
    {
        var bank = await CatalogAuthoringAccess.BankAsync(db, input.BankType, ct);
        var saved = await QuestionAsync(db, input, bank.BankId, actorId, null, ct);
        await db.SaveChangesAsync(ct);
        // Standalone cards remain single questions in the UI. Versioned delivery always pins a set.
        var membership = await db.QuestionSetItems.Include(x => x.SetVersion)
            .Where(x => x.QuestionVersionId == saved.Id && x.SetVersion.StimulusVersionId == null && x.SetVersion.DeletedAt == null)
            .SingleOrDefaultAsync(ct);
        if (membership is null)
        {
            var previousSetKey = input.SupersedesVersionId is long previous
                ? await db.QuestionSetItems.Where(i => i.QuestionVersionId == previous && i.SetVersion.StimulusVersionId == null)
                    .Select(i => i.SetVersion.SetKey).FirstOrDefaultAsync(ct) : null;
            var key = previousSetKey ?? $"single:{Guid.NewGuid():N}";
            var version = await db.QuestionSetVersions.Where(s => s.SetKey == key).Select(s => (int?)s.VersionNumber).MaxAsync(ct) ?? 0;
            var set = new QuestionSetVersion { SetKey=key, BankId=bank.BankId, VersionNumber=version+1, CreatedBy=actorId,
                Title=saved.Prompt.Length>300 ? saved.Prompt[..300] : saved.Prompt };
            db.QuestionSetVersions.Add(set);
            await db.SaveChangesAsync(ct);
            db.QuestionSetItems.Add(new QuestionSetItem { BankId=bank.BankId, SetVersionId=set.Id, QuestionVersionId=saved.Id, DisplayOrder=0 });
        }
        else
        {
            membership.SetVersion.UpdatedAt = DateTimeOffset.UtcNow;
            membership.SetVersion.Title = saved.Prompt.Length>300 ? saved.Prompt[..300] : saved.Prompt;
        }
        await db.SaveChangesAsync(ct);
        return saved;
    }

    internal static async Task<QuestionSetVersion> SaveSetAsync(IApplicationDbContext db, CatalogSetInput input, long actorId, CancellationToken ct)
    {
        QuestionSetVersion saved;
        var bank = await CatalogAuthoringAccess.BankAsync(db, input.BankType, ct);
        QuestionSetVersion? previous = null;
        if (input.Id is long id)
        {
            saved = await db.QuestionSetVersions.Include(s => s.Items).SingleOrDefaultAsync(s => s.Id == id && s.BankId == bank.BankId && s.DeletedAt == null, ct)
                ?? throw new NotFoundException("Question set", id);
            if (saved.ReviewStatus != "Draft" || saved.SealedAt != null)
                throw new ConflictException("Create a successor draft to change approved content.", "CATALOG_VERSION_SEALED");
            CheckRevision(saved.UpdatedAt, input.ExpectedUpdatedAt);
        }
        else
        {
            if (input.SupersedesVersionId is long previousId)
            {
                previous = await db.QuestionSetVersions.Include(s => s.Items).SingleOrDefaultAsync(s => s.Id == previousId && s.BankId == bank.BankId && s.DeletedAt == null, ct)
                    ?? throw new NotFoundException("Question set", previousId);
                if (await db.QuestionSetVersions.AnyAsync(s => s.SetKey == previous.SetKey && s.ReviewStatus == "Draft" && s.DeletedAt == null, ct))
                    throw new ConflictException("A draft already exists for this set. Open that draft to continue.", "CATALOG_DRAFT_EXISTS");
            }
            saved = new QuestionSetVersion
            {
                SetKey=previous?.SetKey ?? $"set:{Guid.NewGuid():N}", BankId=bank.BankId, CreatedBy=actorId,
                VersionNumber=previous is null ? 1 : (await db.QuestionSetVersions.Where(s => s.SetKey == previous.SetKey).MaxAsync(s => s.VersionNumber, ct))+1
            };
            db.QuestionSetVersions.Add(saved);
        }
        if (input.Stimulus.Kind != input.SkillCode || input.Questions.Any(q => q.SkillCode != input.SkillCode || q.BankType != input.BankType))
            throw new Common.Exceptions.ValidationException("Questions", "The passage/audio and all questions must belong to this skill and bank.");
        var stimulus = await StimulusAsync(db, saved, input, bank.BankId, ct);
        if (previous?.StimulusVersionId is long previousStimulusId)
        {
            var references = await db.ContentSourceReferences.AsNoTracking()
                .Where(r => r.StimulusVersionId == previousStimulusId).ToArrayAsync(ct);
            foreach (var reference in references)
                db.ContentSourceReferences.Add(new ContentSourceReference
                {
                    StimulusVersionId = stimulus.Id,
                    SourceSegmentId = reference.SourceSegmentId,
                    Quote = reference.Quote
                });
        }
        saved.StimulusVersionId = stimulus.Id;
        saved.Title = input.Title.Trim();
        saved.UpdatedAt = DateTimeOffset.UtcNow;
        await db.SaveChangesAsync(ct);
        var oldItems = saved.Items.ToArray();
        db.QuestionSetItems.RemoveRange(oldItems);
        await db.SaveChangesAsync(ct);
        var included = new HashSet<long>();
        for (var index = 0; index < input.Questions.Length; index++)
        {
            var q = input.Questions[index];
            if (q.Id is long qid && !oldItems.Any(i => i.QuestionVersionId == qid))
                throw new Common.Exceptions.ValidationException("Questions", "A saved question must already belong to this set.");
            if (q.SupersedesVersionId is long oldId && (previous is null || !previous.Items.Any(i => i.QuestionVersionId == oldId)))
                throw new Common.Exceptions.ValidationException("Questions", "The successor must refer to a question in the previous set.");
            var child = await QuestionAsync(db, q, bank.BankId, actorId, stimulus, ct);
            child.PayloadJson = JsonSerializer.Serialize(new { allowedPlays=input.Stimulus.AllowedPlays });
            await db.SaveChangesAsync(ct);
            if (!included.Add(child.Id)) throw new Common.Exceptions.ValidationException("Questions", "A question cannot appear twice in one set.");
            db.QuestionSetItems.Add(new QuestionSetItem { BankId=bank.BankId, SetVersionId=saved.Id, QuestionVersionId=child.Id, DisplayOrder=index });
        }
        foreach (var removed in oldItems.Where(i => !included.Contains(i.QuestionVersionId)))
        {
            var child = await db.QuestionContentVersions.SingleAsync(q => q.Id == removed.QuestionVersionId, ct);
            CatalogWorkflowPolicy.RequireEditable(child);
            child.DeletedAt=DateTimeOffset.UtcNow; child.DeletedBy=actorId;
        }
        await db.SaveChangesAsync(ct);
        return saved;
    }

    internal static void CheckRevision(DateTimeOffset actual, DateTimeOffset? expected)
    {
        if (expected is null || expected.Value != actual)
            throw new ConflictException("This content changed in another session. Reload before saving.", "CATALOG_VERSION_CONFLICT");
    }

    internal static async Task<QuestionContentVersion> QuestionAsync(IApplicationDbContext db,
        CatalogQuestionInput input, long bankId, long actorId, ContentStimulusVersion? stimulus, CancellationToken ct)
    {
        var skill = await db.SkillAreas.AsNoTracking().SingleOrDefaultAsync(s => s.Name == input.SkillCode, ct);
        if (skill is null || skill.Id != input.SkillAreaId)
            throw new Common.Exceptions.ValidationException("SkillAreaId", "The skill ID does not match the selected skill. Reload the lookup data.");
        _ = CatalogDetailLabel.NormalizeManualOrThrow(input.DetailLabel);
        if (input.SourceSegmentId is long segment && !await (from s in db.SourceSegments join d in db.SourceDocumentVersions on s.DocumentVersionId equals d.Id
            where s.Id == segment && d.BankId == bankId select s.Id).AnyAsync(ct))
            throw new Common.Exceptions.ValidationException("SourceSegmentId", "The source does not belong to this bank.");
        if (input.OriginKind is "AI" or "Import" && (input.ContentJobId is null || !await db.ContentJobs.AnyAsync(j => j.Id == input.ContentJobId && j.BankId == bankId, ct)))
            throw new Common.Exceptions.ValidationException("ContentJobId", "Keep the source processing job for imported or generated content.");
        QuestionContentVersion version;
        QuestionContentVersion? predecessor = null;
        if (input.Id is long id)
        {
            version = await db.QuestionContentVersions.Include(q => q.Options)
                .SingleOrDefaultAsync(q => q.Id == id && q.BankId == bankId, ct) ?? throw new NotFoundException("Question version", id);
            CatalogWorkflowPolicy.RequireEditable(version);
            CheckRevision(version.UpdatedAt, input.ExpectedUpdatedAt);
            db.QuestionVersionOptions.RemoveRange(version.Options);
            await db.SaveChangesAsync(ct);
            version.Options.Clear();
        }
        else
        {
            QuestionContentVersion? previous = null;
            if (input.SupersedesVersionId is long previousId)
            {
                previous = await db.QuestionContentVersions.SingleOrDefaultAsync(q => q.Id == previousId && q.BankId == bankId && q.DeletedAt == null, ct)
                    ?? throw new NotFoundException("Question version", previousId);
                if (await db.QuestionContentVersions.AnyAsync(q => q.QuestionId == previous.QuestionId && q.ReviewStatus == "Draft" && q.DeletedAt == null, ct))
                    throw new ConflictException("A draft already exists for this question. Open that draft to continue.", "CATALOG_DRAFT_EXISTS");
            }
            long questionId;
            long familyId;
            predecessor = previous;
            if (previous is not null) { questionId=previous.QuestionId; familyId=previous.FamilyId; }
            else
            {
                var bankType = await db.QuestionBanks.Where(b => b.Id == bankId).Select(b => b.Type).SingleAsync(ct);
                var carrier = CatalogWorkflowPolicy.CreateCarrier(bankId,bankType,skill.Id,input.Type,actorId);
                var family = new QuestionFamily { Code=$"catalog:{Guid.NewGuid():N}", ProtectedPurpose=bankType == BankType.Placement ? "Placement" : "None" };
                db.Questions.Add(carrier); db.QuestionFamilies.Add(family);
                await db.SaveChangesAsync(ct); questionId=carrier.Id; familyId=family.Id;
            }
            version = new QuestionContentVersion
            {
                QuestionId=questionId, BankId=bankId, FamilyId=familyId, CreatedBy=actorId,
                VersionNumber=previous is null ? 1 : (await db.QuestionContentVersions.Where(q => q.QuestionId == questionId).MaxAsync(q => q.VersionNumber, ct))+1,
                SupersedesVersionId=previous?.Id
            };
            db.QuestionContentVersions.Add(version);
        }
        version.SkillAreaId=skill.Id; version.Type=input.Type.ToString(); version.Prompt=CatalogPromptText.StripQuestionNumber(input.Prompt.Trim());
        version.MaxPoints=input.MaxPoints; version.TargetCefr=input.TargetCefr; version.OriginKind=input.OriginKind;
        version.ContentJobId=input.ContentJobId;
        version.SourceSegmentId=input.SourceSegmentId ?? version.SourceSegmentId ?? predecessor?.SourceSegmentId;
        if (version.SourceSegmentId is null && input.Id is long currentId && version.ContentJobId is not null)
            version.SourceSegmentId = await db.ContentSourceReferences.AsNoTracking()
                .Where(r => r.QuestionVersionId == currentId).OrderBy(r => r.Id)
                .Select(r => (long?)r.SourceSegmentId).FirstOrDefaultAsync(ct);
        version.ExplanationJson=JsonSerializer.Serialize(input.Explanation, new JsonSerializerOptions(JsonSerializerDefaults.Web));
        version.StimulusVersionId=stimulus?.Id; version.UpdatedAt=DateTimeOffset.UtcNow;
        version.DuplicateFingerprint=CatalogWorkflowPolicy.Fingerprint(version.Prompt,input.Options.Select(o => o.Content),stimulus?.Text ?? stimulus?.ContentHash);
        await db.SaveChangesAsync(ct);
        if (predecessor is not null)
        {
            var references = await db.ContentSourceReferences.AsNoTracking()
                .Where(r => r.QuestionVersionId == predecessor.Id).OrderBy(r => r.Id).ToArrayAsync(ct);
            version.SourceSegmentId ??= references.FirstOrDefault()?.SourceSegmentId;
            foreach (var reference in references)
                db.ContentSourceReferences.Add(new ContentSourceReference
                {
                    QuestionVersionId = version.Id,
                    SourceSegmentId = reference.SourceSegmentId,
                    Quote = reference.Quote
                });
        }
        foreach (var (option,index) in input.Options.OrderBy(x => x.DisplayOrder).Select((value,index)=>(value,index)))
            version.Options.Add(new QuestionVersionOption { QuestionVersionId=version.Id, OptionKey=option.OptionKey, Content=option.Content.Trim(), DisplayOrder=index, IsCorrect=option.IsCorrect });
        var preserveExistingSkillArea = version.SupersedesVersionId.HasValue && !version.IsCurrentForSelection;
        await UpsertDetailLabelAsync(db, bankId, skill.Id, version.QuestionId, input.DetailLabel, actorId, preserveExistingSkillArea, version.UpdatedAt, ct);
        return version;
    }

    internal static async Task<string?> UpsertDetailLabelAsync(
        IApplicationDbContext db,
        long bankId,
        int skillAreaId,
        long questionId,
        string? rawDetailLabel,
        long actorId,
        bool preserveExistingSkillArea,
        DateTimeOffset now,
        CancellationToken ct)
    {
        var normalized = CatalogDetailLabel.NormalizeManualOrThrow(rawDetailLabel);
        var existing = await db.QuestionDetailLabels.SingleOrDefaultAsync(x => x.QuestionId == questionId, ct);
        if (normalized is null)
        {
            if (existing is not null)
            {
                db.QuestionDetailLabels.Remove(existing);
                await db.SaveChangesAsync(ct);
            }
            return null;
        }

        var targetSkillAreaId = skillAreaId;
        if (preserveExistingSkillArea)
        {
            targetSkillAreaId = existing?.SkillAreaId
                ?? await db.QuestionContentVersions.AsNoTracking()
                    .Where(q => q.QuestionId == questionId && q.DeletedAt == null && q.IsCurrentForSelection)
                    .Select(q => (int?)q.SkillAreaId)
                    .FirstOrDefaultAsync(ct)
                ?? skillAreaId;
        }

        var matchingInSkill = await db.QuestionDetailLabels.AsNoTracking()
            .Where(x => x.BankId == bankId && x.SkillAreaId == targetSkillAreaId && x.LabelKey == normalized.Key && x.QuestionId != questionId)
            .ToArrayAsync(ct);
        var canonicalLabel = CatalogDetailLabel.ResolveCanonicalSpelling(matchingInSkill, normalized.Label, normalized.Key);

        if (existing is null)
        {
            db.QuestionDetailLabels.Add(new QuestionDetailLabel
            {
                QuestionId = questionId,
                BankId = bankId,
                SkillAreaId = targetSkillAreaId,
                Label = canonicalLabel,
                LabelKey = normalized.Key,
                CreatedAt = now,
                UpdatedAt = now,
                UpdatedBy = actorId
            });
        }
        else
        {
            existing.SkillAreaId = targetSkillAreaId;
            existing.Label = canonicalLabel;
            existing.LabelKey = normalized.Key;
            existing.UpdatedAt = now;
            existing.UpdatedBy = actorId;
        }

        await db.SaveChangesAsync(ct);
        return canonicalLabel;
    }

    internal static async Task<ContentStimulusVersion> StimulusAsync(IApplicationDbContext db,
        QuestionSetVersion set, CatalogSetInput input, long bankId, CancellationToken ct)
    {
        var previous = set.StimulusVersionId is long existing ? await db.ContentStimulusVersions.SingleAsync(s => s.Id == existing, ct) : null;
        if (previous?.SealedAt is not null) throw new ConflictException("Create a new version to change a sealed passage or audio.", "CATALOG_VERSION_SEALED");
        ContentStimulusVersion version;
        if (previous is not null) version=previous;
        else
        {
            var key=$"stimulus:{Guid.NewGuid():N}";
            var stimulus = new ContentStimulus { StimulusKey=key,BankId=bankId,Kind=input.SkillCode };
            db.ContentStimuli.Add(stimulus); await db.SaveChangesAsync(ct);
            version=new ContentStimulusVersion { StimulusId=stimulus.Id,StimulusKey=key,Kind=input.SkillCode };
            db.ContentStimulusVersions.Add(version);
        }
        var value=input.Stimulus;
        if (value.DurationSeconds is <= 0 or > CatalogStimulusInput.MaximumDurationSeconds)
            throw new Common.Exceptions.ValidationException("Stimulus.DurationSeconds", "Choose audio with a valid duration.");
        string? audioHash=null;
        if (value.Kind == "Reading" && string.IsNullOrWhiteSpace(value.Text))
            throw new Common.Exceptions.ValidationException("Stimulus.Text", "Provide a reading passage before saving the set.");
        if (value.Kind == "Listening")
        {
            audioHash=await db.SourceDocumentVersions.Where(d=>d.BankId==bankId && d.StorageKey==value.AudioStorageKey && d.MediaType.StartsWith("audio/"))
                .Select(d=>d.Sha256).FirstOrDefaultAsync(ct);
            if (string.IsNullOrWhiteSpace(value.AudioStorageKey) || audioHash is null)
                throw new Common.Exceptions.ValidationException("Stimulus.AudioStorageKey", "Upload a valid audio file to this bank before saving.");
        }
        version.Title=value.Title.Trim(); version.Text=value.Kind == "Reading" ? value.Text : null;
        version.AudioStorageKey=value.Kind == "Listening" ? value.AudioStorageKey : null;
        version.Transcript=value.Kind == "Listening" ? value.Transcript : null;
        version.DurationMilliseconds=value.DurationSeconds is > 0 ? checked((int)(value.DurationSeconds.Value*1000)) : null;
        version.ContentHash=CatalogWorkflowPolicy.Fingerprint(version.Text ?? "",[],audioHash);
        await db.SaveChangesAsync(ct); return version;
    }
}
