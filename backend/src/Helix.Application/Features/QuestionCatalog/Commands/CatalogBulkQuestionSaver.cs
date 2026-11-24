using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.QuestionCatalog.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.QuestionCatalog.Commands;

/// <summary>
/// Saves many new standalone questions of one document run with a fixed number of database round trips instead of about
/// nine per question. Every question is validated exactly as <see cref="CatalogProposalSaver"/> does; then the carriers,
/// families, versions, options and single-question sets of all of them are written in one statement batch, and their
/// detail labels and source quotations in a second one. What is stored is the same as saving them one by one.
/// Runs inside the caller's catalog authoring transaction; the caller writes the returned manifest.
/// </summary>
internal static class CatalogBulkQuestionSaver
{
    internal sealed record Item(string ProposalId, CatalogQuestionInput Question);

    /// <summary>A proposal this saver can take: a question that was never saved, with nothing it replaces.</summary>
    internal static bool Accepts(CatalogDocumentManifest manifest, string proposalId, CatalogQuestionInput? question, CatalogSetInput? set)
    {
        var stored = manifest.Proposals.SingleOrDefault(p => p.Proposal.Id == proposalId);
        return stored is { Discarded: false, SavedEntryId: null } && stored.Proposal.EntryKind == "question"
            && question is not null && set is null && question.Id is null && question.SupersedesVersionId is null;
    }

    internal static async Task<(IReadOnlyDictionary<string, string> SavedIds, CatalogDocumentManifest Manifest)> SaveAsync(
        IApplicationDbContext db, AuthenticatedActor actor, CatalogBank bank, BankType bankType, ContentJob job,
        CatalogDocumentManifest manifest, long[] sourceIds, IReadOnlyList<Item> items, CatalogSaveContext context, CancellationToken token)
    {
        var origin = CatalogDocumentJobs.Read<CatalogDocumentSettings>(job.ParametersJson).Mode == "ExtractQuestions" ? "Import" : "AI";
        var bankTypeValue = await context.BankTypeAsync(db, bank.BankId, token);
        var prepared = new List<(Item Item, CatalogStoredProposal Stored, CatalogQuestionInput Input, SkillArea Skill,
            CatalogDetailLabel.Normalized? Label, string Fingerprint)>();

        // 1) Validate everything first, exactly like the one-by-one save, so nothing is written when one item is wrong.
        foreach (var item in items)
        {
            var stored = manifest.Proposals.Single(p => p.Proposal.Id == item.ProposalId);
            var references = stored.Proposal.References;
            if (!await context.SegmentInJobSourcesAsync(db, references[0].SegmentId, sourceIds, token))
                throw new Common.Exceptions.ForbiddenAccessException("The proposal source is not part of this job.");
            var input = item.Question with { BankType = bankType, OriginKind = origin, ContentJobId = job.Id,
                SourceSegmentId = references[0].SegmentId, SupersedesVersionId = null, Id = null };
            var validation = await new CatalogQuestionInputValidator().ValidateAsync(input, token);
            if (!validation.IsValid) throw new Common.Exceptions.ValidationException(validation.Errors);
            if (input.SkillCode is not ("Grammar" or "Vocabulary"))
                throw new Common.Exceptions.ValidationException("SkillCode", "Use Grammar or Vocabulary for a standalone question.");
            var skill = await context.SkillAsync(db, input.SkillCode, token);
            if (skill is null || skill.Id != input.SkillAreaId)
                throw new Common.Exceptions.ValidationException("SkillAreaId", "The skill ID does not match the selected skill. Reload the lookup data.");
            var label = CatalogDetailLabel.NormalizeManualOrThrow(input.DetailLabel);
            if (input.SourceSegmentId is long segment && !await context.SegmentInBankAsync(db, segment, bank.BankId, token))
                throw new Common.Exceptions.ValidationException("SourceSegmentId", "The source does not belong to this bank.");
            if (!await context.JobInBankAsync(db, job.Id, bank.BankId, token))
                throw new Common.Exceptions.ValidationException("ContentJobId", "Keep the source processing job for imported or generated content.");
            var fingerprint = Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(
                CatalogDocumentJobs.Write(new { Question = item.Question, Set = (CatalogSetInput?)null }))));
            prepared.Add((item, stored, input, skill, label, fingerprint));
        }

        // 2) Carriers, families, versions with their options, and the single-question set of each, in one statement batch.
        var json = new JsonSerializerOptions(JsonSerializerDefaults.Web);
        var versions = new List<QuestionContentVersion>();
        foreach (var (_, _, input, skill, _, _) in prepared)
        {
            var carrier = CatalogWorkflowPolicy.CreateCarrier(bank.BankId, bankTypeValue, skill.Id, input.Type, actor.Id);
            var family = new QuestionFamily { Code = $"catalog:{Guid.NewGuid():N}", ProtectedPurpose = bankTypeValue == BankType.Placement ? "Placement" : "None" };
            var prompt = CatalogPromptText.StripQuestionNumber(input.Prompt.Trim());
            var version = new QuestionContentVersion
            {
                Question = carrier, Family = family, BankId = bank.BankId, CreatedBy = actor.Id, VersionNumber = 1,
                SkillAreaId = skill.Id, Type = input.Type.ToString(), Prompt = prompt, MaxPoints = input.MaxPoints,
                TargetCefr = input.TargetCefr, OriginKind = input.OriginKind, ContentJobId = input.ContentJobId,
                SourceSegmentId = input.SourceSegmentId, ExplanationJson = JsonSerializer.Serialize(input.Explanation, json),
                UpdatedAt = DateTimeOffset.UtcNow,
                DuplicateFingerprint = CatalogWorkflowPolicy.Fingerprint(prompt, input.Options.Select(o => o.Content), null)
            };
            foreach (var (option, index) in input.Options.OrderBy(x => x.DisplayOrder).Select((value, index) => (value, index)))
                version.Options.Add(new QuestionVersionOption { OptionKey = option.OptionKey, Content = option.Content.Trim(), DisplayOrder = index, IsCorrect = option.IsCorrect });
            db.Questions.Add(carrier); db.QuestionFamilies.Add(family); db.QuestionContentVersions.Add(version);
            var set = new QuestionSetVersion { SetKey = $"single:{Guid.NewGuid():N}", BankId = bank.BankId, VersionNumber = 1, CreatedBy = actor.Id,
                Title = prompt.Length > 300 ? prompt[..300] : prompt };
            db.QuestionSetVersions.Add(set);
            db.QuestionSetItems.Add(new QuestionSetItem { BankId = bank.BankId, SetVersion = set, QuestionVersion = version, DisplayOrder = 0 });
            versions.Add(version);
        }
        await db.SaveChangesAsync(token);

        // 3) Detail labels (one lookup for every label key of the batch) and source quotations, in a second statement batch.
        var keys = prepared.Where(p => p.Label is not null).Select(p => p.Label!.Key).Distinct(StringComparer.Ordinal).ToArray();
        var existingLabels = keys.Length == 0 ? new List<QuestionDetailLabel>() : await db.QuestionDetailLabels.AsNoTracking()
            .Where(x => x.BankId == bank.BankId && keys.Contains(x.LabelKey)).ToListAsync(token);
        var savedIds = new Dictionary<string, string>(StringComparer.Ordinal);
        for (var i = 0; i < prepared.Count; i++)
        {
            var (item, stored, _, skill, label, _) = prepared[i];
            var version = versions[i];
            if (label is not null)
            {
                // Like the one-by-one save: the earliest spelling of this key in the skill wins, including labels added
                // earlier in this same batch.
                var canonical = CatalogDetailLabel.ResolveCanonicalSpelling(
                    existingLabels.Where(x => x.SkillAreaId == skill.Id && x.QuestionId != version.QuestionId), label.Label, label.Key);
                var row = new QuestionDetailLabel { QuestionId = version.QuestionId, BankId = bank.BankId, SkillAreaId = skill.Id,
                    Label = canonical, LabelKey = label.Key, CreatedAt = version.UpdatedAt, UpdatedAt = version.UpdatedAt, UpdatedBy = actor.Id };
                db.QuestionDetailLabels.Add(row);
                existingLabels.Add(row);
            }
            foreach (var reference in stored.Proposal.References)
                db.ContentSourceReferences.Add(new ContentSourceReference { QuestionVersionId = version.Id, SourceSegmentId = reference.SegmentId, Quote = reference.Quote });
            savedIds[item.ProposalId] = $"q-{version.Id}";
        }
        var fingerprints = prepared.ToDictionary(p => p.Item.ProposalId, p => p.Fingerprint, StringComparer.Ordinal);
        var next = manifest with
        {
            Proposals = manifest.Proposals.Select(p => savedIds.TryGetValue(p.Proposal.Id, out var id)
                ? p with { SavedEntryId = id, SavedPayloadFingerprint = fingerprints[p.Proposal.Id] } : p).ToArray()
        };
        return (savedIds, next);
    }
}
