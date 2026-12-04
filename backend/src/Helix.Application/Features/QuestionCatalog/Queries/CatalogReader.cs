using System.Globalization;
using System.Text.Json;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.QuestionCatalog.DTOs;
using Helix.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.QuestionCatalog.Queries;

internal static class CatalogReader
{
    internal static (string Kind, long Id) ParseId(string id)
    {
        var parts = id.Split('-', 2);
        if (parts.Length != 2 || parts[0] is not ("q" or "set") ||
            !long.TryParse(parts[1], NumberStyles.None, CultureInfo.InvariantCulture, out var value) || value <= 0)
            throw new ValidationException("EntryId", "Choose a valid catalog entry.");
        return (parts[0] == "q" ? "question" : "questionSet", value);
    }

    internal static async Task<CatalogLookupDto> LookupsAsync(IApplicationDbContext db, CancellationToken ct)
    {
        var skillNames = new[] { "Grammar", "Vocabulary", "Reading", "Listening" };
        var skills = await db.SkillAreas.AsNoTracking().Where(x => skillNames.Contains(x.Name)).ToArrayAsync(ct);
        return new CatalogLookupDto(skills.Select(s => new CatalogSkillDto(s.Id, s.Name, s.Name,
            s.Name is "Reading" or "Listening" ? "stimulusSet" : "standalone")).ToArray());
    }

    internal static async Task<IReadOnlyList<CatalogEntryDto>> EntriesAsync(IApplicationDbContext db,
        QuestionBank bank, IReadOnlyList<DirectoryRow> rows, CancellationToken ct)
    {
        if (rows.Count == 0) return [];
        var questionIds = rows.Where(x => x.EntryKind == "question").Select(x => x.VersionId).ToArray();
        var setIds = rows.Where(x => x.EntryKind == "questionSet").Select(x => x.VersionId).ToArray();
        var sets = setIds.Length == 0
            ? []
            : await db.QuestionSetVersions.AsNoTracking().Include(s => s.Items)
                .Where(s => setIds.Contains(s.Id) && s.BankId == bank.Id && s.DeletedAt == null).ToArrayAsync(ct);
        var allQuestionIds = questionIds.Concat(sets.SelectMany(s => s.Items).Select(i => i.QuestionVersionId)).Distinct().ToArray();
        if (allQuestionIds.Length == 0) return [];
        var questions = await db.QuestionContentVersions.AsNoTracking().Include(q => q.Options)
            .Where(q => allQuestionIds.Contains(q.Id) && q.BankId == bank.Id && q.DeletedAt == null).ToArrayAsync(ct);
        var skillIds = questions.Select(q => q.SkillAreaId).Distinct().ToArray();
        var skills = skillIds.Length == 0
            ? new Dictionary<int, string>()
            : await db.SkillAreas.AsNoTracking().Where(s => skillIds.Contains(s.Id)).ToDictionaryAsync(s => s.Id, s => s.Name, ct);
        var reviews = await db.QuestionReviewDecisions.AsNoTracking().Where(r => allQuestionIds.Contains(r.QuestionVersionId))
            .OrderByDescending(r => r.CreatedAt).ThenByDescending(r => r.Id).ToArrayAsync(ct);
        var setReviews = setIds.Length == 0
            ? []
            : await db.QuestionSetReviewDecisions.AsNoTracking().Where(r => setIds.Contains(r.SetVersionId))
                .OrderByDescending(r => r.CreatedAt).ThenByDescending(r => r.Id).ToArrayAsync(ct);
        var userIds = questions.Select(q => q.CreatedBy).Concat(sets.Select(s => s.CreatedBy))
            .Concat(reviews.Select(r => r.ReviewerId)).Concat(setReviews.Select(r => r.ReviewerId)).Distinct().ToArray();
        var names = userIds.Length == 0
            ? new Dictionary<long, string>()
            : await db.Users.AsNoTracking().Where(u => userIds.Contains(u.Id)).ToDictionaryAsync(u => u.Id, u => u.FullName, ct);
        var segmentIds = questions.Where(q => q.SourceSegmentId != null).Select(q => q.SourceSegmentId!.Value).Distinct().ToArray();
        var segments = segmentIds.Length == 0
            ? new Dictionary<long, SourceSegment>()
            : await db.SourceSegments.AsNoTracking().Where(s => segmentIds.Contains(s.Id)).ToDictionaryAsync(s => s.Id, ct);
        var documentIds = segments.Values.Select(s => s.DocumentVersionId).Distinct().ToArray();
        var documents = documentIds.Length == 0
            ? new Dictionary<long, SourceDocumentVersion>()
            : await db.SourceDocumentVersions.AsNoTracking().Where(d => documentIds.Contains(d.Id) && d.BankId == bank.Id).ToDictionaryAsync(d => d.Id, ct);
        var stimuliIds = sets.Where(s => s.StimulusVersionId != null).Select(s => s.StimulusVersionId!.Value).Distinct().ToArray();
        var stimuli = stimuliIds.Length == 0
            ? new Dictionary<long, ContentStimulusVersion>()
            : await db.ContentStimulusVersions.AsNoTracking().Where(s => stimuliIds.Contains(s.Id)).ToDictionaryAsync(s => s.Id, ct);
        var baseQuestionIds = questions.Select(q => q.QuestionId).Distinct().ToArray();
        var detailLabels = baseQuestionIds.Length == 0
            ? new Dictionary<long, string>()
            : (await db.QuestionDetailLabels.AsNoTracking()
                .Where(l => l.BankId == bank.Id && baseQuestionIds.Contains(l.QuestionId))
                .Select(l => new { l.QuestionId, l.Label })
                .ToArrayAsync(ct))
                .GroupBy(l => l.QuestionId)
                .ToDictionary(g => g.Key, g => g.First().Label);

        // Self-study facts. Guarded like the other optional sets: a test double or an older database may not have them.
        // Only the self-study bank holds self-study questions and reports, and only AI questions come from a self-study job.
        var practice = bank.Type == Domain.Enums.BankType.Practice;
        var jobIds = practice
            ? questions.Where(q => q.OriginKind == "AI" && q.ContentJobId != null).Select(q => q.ContentJobId!.Value).Distinct().ToArray()
            : [];
        var selfStudyJobs = jobIds.Length == 0 || db.ContentJobs is null
            ? new HashSet<long>()
            : (await db.ContentJobs.AsNoTracking().Where(j => jobIds.Contains(j.Id) && j.Kind == SelfStudy.Ai.SelfStudyAiNames.JobKind)
                .Select(j => j.Id).ToArrayAsync(ct)).ToHashSet();
        var reports = !practice || db.SelfStudyQuestionReports is null
            ? []
            : await db.SelfStudyQuestionReports.AsNoTracking()
                .Where(r => allQuestionIds.Contains(r.QuestionVersionId) && r.Status == SelfStudy.SelfStudyReportStatuses.Open)
                .OrderByDescending(r => r.CreatedAt).ThenByDescending(r => r.Id)
                .Select(r => new { r.QuestionVersionId, Dto = new CatalogStudentReportDto(r.Id, r.Reason, r.Note, r.CreatedAt) })
                .ToArrayAsync(ct);
        var reportsByVersion = reports.ToLookup(r => r.QuestionVersionId, r => r.Dto);

        CatalogQuestionDto Map(QuestionContentVersion q)
        {
            var selfStudy = q.ContentJobId is long job && selfStudyJobs.Contains(job);
            var skill = skills.GetValueOrDefault(q.SkillAreaId) ?? "";
            var review = reviews.FirstOrDefault(r => r.QuestionVersionId == q.Id);
            var segment = q.SourceSegmentId is long sid ? segments.GetValueOrDefault(sid) : null;
            return new CatalogQuestionDto
            {
                Id=q.Id, QuestionId=q.QuestionId, BankId=q.BankId, BankType=bank.Type, VersionNumber=q.VersionNumber,
                SupersedesVersionId=q.SupersedesVersionId, SkillAreaId=q.SkillAreaId, SkillCode=skill,
                Type=Enum.Parse<Domain.Enums.QuestionType>(q.Type),
                Prompt=q.Prompt, MaxPoints=q.MaxPoints, TargetCefr=q.TargetCefr,
                ReviewStatus=q.ReviewStatus == "Approved" ? "Approved" : "Draft", EligibilityStatus=q.EligibilityStatus,
                OriginKind=q.OriginKind, ContentJobId=q.ContentJobId,
                SourceDocumentName=segment is not null ? documents.GetValueOrDefault(segment.DocumentVersionId)?.Citation : null,
                SourceSegmentSnippet=segment?.ExtractedText, SourceSegmentId=q.SourceSegmentId,
                DetailLabel=detailLabels.GetValueOrDefault(q.QuestionId),
                Options=q.Options.OrderBy(o => o.DisplayOrder).Select(o => new CatalogOptionDto(o.Id,o.OptionKey,o.Content,o.DisplayOrder,o.IsCorrect)).ToArray(),
                Explanation=Deserialize<CatalogExplanation>(q.ExplanationJson) ?? new(""),
                ContentHash=q.ContentHash, SealedAt=q.SealedAt, CreatedByUserId=q.CreatedBy,
                // A self-study question records the student who caused it; that name is not for the coordinator's screen.
                CreatedByName=selfStudy ? "" : names.GetValueOrDefault(q.CreatedBy) ?? "", ReviewedByUserId=review?.ReviewerId,
                ReviewedByName=review is not null ? names.GetValueOrDefault(review.ReviewerId) : null,
                ReviewNotes=review?.Comment, UpdatedAt=q.UpdatedAt,
                SelfStudyGenerated=selfStudy,
                StudentReports=reportsByVersion[q.Id].Take(20).ToArray()
            };
        }
        var mappedQuestions = questions.ToDictionary(q => q.Id, Map);
        var entries = new Dictionary<string, CatalogEntryDto>();
        foreach (var id in questionIds)
            if (mappedQuestions.TryGetValue(id, out var q)) entries.Add($"q-{id}", new("question", $"q-{id}", q));
        foreach (var s in sets)
        {
            var children = s.Items.OrderBy(i => i.DisplayOrder).Select(i => mappedQuestions.GetValueOrDefault(i.QuestionVersionId)).OfType<CatalogQuestionDto>().ToArray();
            if (!stimuli.TryGetValue(s.StimulusVersionId!.Value, out var stimulus) || children.Length != s.Items.Count) continue;
            var first = children.FirstOrDefault();
            var review = setReviews.FirstOrDefault(r => r.SetVersionId == s.Id);
            var levels = children.Select(q => q.TargetCefr).Distinct().ToArray();
            var dto = new CatalogSetDto
            {
                Id=s.Id, QuestionSetId=s.Id, BankId=s.BankId, BankType=bank.Type, VersionNumber=s.VersionNumber,
                Title=s.Title, SkillAreaId=first?.SkillAreaId ?? 0, SkillCode=stimulus.Kind,
                TargetCefr=levels.Length == 1 ? levels[0] : null,
                ReviewStatus=s.ReviewStatus == "Approved" ? "Approved" : "Draft", EligibilityStatus=s.EligibilityStatus,
                OriginKind=first?.OriginKind ?? "Manual", ContentJobId=first?.ContentJobId,
                SourceDocumentName=first?.SourceDocumentName, SourceSegmentSnippet=first?.SourceSegmentSnippet,
                Stimulus=new(stimulus.Id,stimulus.StimulusId,stimulus.VersionNumber,stimulus.Kind,stimulus.Title,stimulus.Text,
                    stimulus.Text?.Split((char[]?)null,StringSplitOptions.RemoveEmptyEntries).Length,
                    null,stimulus.AudioStorageKey,stimulus.Transcript,stimulus.DurationMilliseconds / 1000m,
                    AllowedPlays(questions.FirstOrDefault(q => q.Id == first?.Id)?.PayloadJson),
                    levels.Length == 1 ? levels[0] : null,s.ReviewStatus,null),
                Questions=children, ContentHash=s.ContentHash, SealedAt=s.SealedAt,
                CreatedByUserId=s.CreatedBy,CreatedByName=names.GetValueOrDefault(s.CreatedBy) ?? "",
                ReviewedByUserId=review?.ReviewerId,ReviewedByName=review is not null ? names.GetValueOrDefault(review.ReviewerId) : null,
                ReviewNotes=review?.Comment,UpdatedAt=s.UpdatedAt
            };
            entries.Add($"set-{s.Id}", new("questionSet", $"set-{s.Id}", Set:dto));
        }
        return rows.Select(r => entries.GetValueOrDefault($"{(r.EntryKind == "question" ? "q" : "set")}-{r.VersionId}"))
            .OfType<CatalogEntryDto>().ToArray();
    }

    private static T? Deserialize<T>(string json)
    {
        try { return JsonSerializer.Deserialize<T>(json, new JsonSerializerOptions(JsonSerializerDefaults.Web)); }
        catch (JsonException) { return default; }
    }
    private static int AllowedPlays(string? json)
    {
        try { using var document = JsonDocument.Parse(json ?? "{}"); return document.RootElement.TryGetProperty("allowedPlays", out var value) && value.TryGetInt32(out var count) ? count : 0; }
        catch (JsonException) { return 0; }
    }
}
