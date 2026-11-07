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
        var skillMap = skills.ToDictionary(x => x.Id, x => x.Name);
        var objectives = await db.LearningObjectives.AsNoTracking().Where(x => skillMap.Keys.Contains(x.SkillAreaId))
            .OrderBy(x => x.Code).ToArrayAsync(ct);
        var topics = await db.ContentTopics.AsNoTracking().OrderBy(x => x.Code).ToArrayAsync(ct);
        CatalogObjectiveDto Map(LearningObjective o) => new(o.Id, o.SkillAreaId, skillMap[o.SkillAreaId], o.Code,
            o.LabelEn, o.LabelEn, o.LabelVi, o.ParentId, o.IsActive, Children: objectives.Where(x => x.ParentId == o.Id).Select(Map).ToArray());
        return new CatalogLookupDto(skills.Select(s => new CatalogSkillDto(s.Id, s.Name, s.Name,
            s.Name == "Grammar" ? "objectiveCluster" : s.Name == "Vocabulary" ? "topic" : "subskill",
            s.Name is "Reading" or "Listening" ? "stimulusSet" : "standalone")).ToArray(),
            objectives.Where(o => o.ParentId == null).Select(Map).ToArray(),
            topics.Select(t => new CatalogTopicDto(t.Id, t.Code, t.LabelEn, t.LabelEn, t.LabelVi, t.IsActive)).ToArray());
    }

    internal static async Task<IReadOnlyList<CatalogEntryDto>> EntriesAsync(IApplicationDbContext db,
        QuestionBank bank, IReadOnlyList<DirectoryRow> rows, CancellationToken ct)
    {
        if (rows.Count == 0) return [];
        var questionIds = rows.Where(x => x.EntryKind == "question").Select(x => x.VersionId).ToArray();
        var setIds = rows.Where(x => x.EntryKind == "questionSet").Select(x => x.VersionId).ToArray();
        var sets = await db.QuestionSetVersions.AsNoTracking().Include(s => s.Items)
            .Where(s => setIds.Contains(s.Id) && s.BankId == bank.Id && s.DeletedAt == null).ToArrayAsync(ct);
        var allQuestionIds = questionIds.Concat(sets.SelectMany(s => s.Items).Select(i => i.QuestionVersionId)).Distinct().ToArray();
        var questions = await db.QuestionContentVersions.AsNoTracking().Include(q => q.Options)
            .Where(q => allQuestionIds.Contains(q.Id) && q.BankId == bank.Id && q.DeletedAt == null).ToArrayAsync(ct);
        var objectiveLinks = await db.QuestionObjectiveLinks.AsNoTracking().Where(o => allQuestionIds.Contains(o.QuestionVersionId)).ToArrayAsync(ct);
        foreach (var question in questions) question.Objectives = objectiveLinks.Where(o => o.QuestionVersionId == question.Id).ToArray();
        var objectiveIds = questions.SelectMany(q => q.Objectives).Select(o => o.ObjectiveId).Distinct().ToArray();
        var objectives = await db.LearningObjectives.AsNoTracking().Where(o => objectiveIds.Contains(o.Id)).ToDictionaryAsync(o => o.Id, ct);
        var parentIds = objectives.Values.Where(o => o.ParentId != null).Select(o => o.ParentId!.Value).Distinct().ToArray();
        foreach (var parent in await db.LearningObjectives.AsNoTracking().Where(o => parentIds.Contains(o.Id)).ToArrayAsync(ct))
            objectives.TryAdd(parent.Id, parent);
        var topicLinks = await db.QuestionTopicLinks.AsNoTracking().Where(t => allQuestionIds.Contains(t.QuestionVersionId)).ToArrayAsync(ct);
        var topicIds = topicLinks.Select(t => t.TopicId).Distinct().ToArray();
        var topics = await db.ContentTopics.AsNoTracking().Where(t => topicIds.Contains(t.Id)).ToDictionaryAsync(t => t.Id, ct);
        var skillIds = questions.Select(q => q.SkillAreaId).Distinct().ToArray();
        var skills = await db.SkillAreas.AsNoTracking().Where(s => skillIds.Contains(s.Id)).ToDictionaryAsync(s => s.Id, s => s.Name, ct);
        var reviews = await db.QuestionReviewDecisions.AsNoTracking().Where(r => allQuestionIds.Contains(r.QuestionVersionId))
            .OrderByDescending(r => r.CreatedAt).ThenByDescending(r => r.Id).ToArrayAsync(ct);
        var setReviews = await db.QuestionSetReviewDecisions.AsNoTracking().Where(r => setIds.Contains(r.SetVersionId))
            .OrderByDescending(r => r.CreatedAt).ThenByDescending(r => r.Id).ToArrayAsync(ct);
        var userIds = questions.Select(q => q.CreatedBy).Concat(sets.Select(s => s.CreatedBy))
            .Concat(reviews.Select(r => r.ReviewerId)).Concat(setReviews.Select(r => r.ReviewerId)).Distinct().ToArray();
        var names = await db.Users.AsNoTracking().Where(u => userIds.Contains(u.Id)).ToDictionaryAsync(u => u.Id, u => u.FullName, ct);
        var segmentIds = questions.Where(q => q.SourceSegmentId != null).Select(q => q.SourceSegmentId!.Value).Distinct().ToArray();
        var segments = await db.SourceSegments.AsNoTracking().Where(s => segmentIds.Contains(s.Id)).ToDictionaryAsync(s => s.Id, ct);
        var documentIds = segments.Values.Select(s => s.DocumentVersionId).Distinct().ToArray();
        var documents = await db.SourceDocumentVersions.AsNoTracking().Where(d => documentIds.Contains(d.Id) && d.BankId == bank.Id).ToDictionaryAsync(d => d.Id, ct);
        var stimuliIds = sets.Where(s => s.StimulusVersionId != null).Select(s => s.StimulusVersionId!.Value).Distinct().ToArray();
        var stimuli = await db.ContentStimulusVersions.AsNoTracking().Where(s => stimuliIds.Contains(s.Id)).ToDictionaryAsync(s => s.Id, ct);

        CatalogQuestionDto Map(QuestionContentVersion q)
        {
            var primaryId = q.Objectives.FirstOrDefault(o => o.IsPrimary)?.ObjectiveId;
            var primary = primaryId is not null ? objectives.GetValueOrDefault(primaryId.Value) : null;
            var root = primary?.ParentId is long p ? objectives.GetValueOrDefault(p) : primary;
            var qTopics = topicLinks.Where(t => t.QuestionVersionId == q.Id).Select(t => topics.GetValueOrDefault(t.TopicId)).OfType<ContentTopic>().ToArray();
            var skill = skills.GetValueOrDefault(q.SkillAreaId) ?? "";
            var groupCode = skill == "Vocabulary" ? qTopics.FirstOrDefault()?.Code : root?.Code;
            var groupName = skill == "Vocabulary" ? qTopics.FirstOrDefault()?.LabelEn : root?.LabelEn;
            var review = reviews.FirstOrDefault(r => r.QuestionVersionId == q.Id);
            var segment = q.SourceSegmentId is long sid ? segments.GetValueOrDefault(sid) : null;
            return new CatalogQuestionDto
            {
                Id=q.Id, QuestionId=q.QuestionId, BankId=q.BankId, BankType=bank.Type, VersionNumber=q.VersionNumber,
                SupersedesVersionId=q.SupersedesVersionId, SkillAreaId=q.SkillAreaId, SkillCode=skill,
                GroupKey=groupCode ?? "", GroupName=groupName ?? "", Type=Enum.Parse<Domain.Enums.QuestionType>(q.Type),
                Prompt=q.Prompt, MaxPoints=q.MaxPoints, TargetCefr=q.TargetCefr,
                ReviewStatus=q.ReviewStatus == "Approved" ? "Approved" : "Draft", EligibilityStatus=q.EligibilityStatus,
                OriginKind=q.OriginKind, ContentJobId=q.ContentJobId,
                SourceDocumentName=segment is not null ? documents.GetValueOrDefault(segment.DocumentVersionId)?.Citation : null,
                SourceSegmentSnippet=segment?.ExtractedText, SourceSegmentId=q.SourceSegmentId, PrimaryObjectiveId=primaryId,
                PrimaryObjectiveCode=primary?.Code, PrimaryObjectiveName=primary?.LabelEn,
                SecondaryObjectiveIds=q.Objectives.Where(o => !o.IsPrimary).Select(o => o.ObjectiveId).ToArray(),
                TopicIds=qTopics.Select(t => t.Id).ToArray(), TopicNames=qTopics.Select(t => t.LabelEn).ToArray(),
                Options=q.Options.OrderBy(o => o.DisplayOrder).Select(o => new CatalogOptionDto(o.Id,o.OptionKey,o.Content,o.DisplayOrder,o.IsCorrect)).ToArray(),
                Explanation=Deserialize<CatalogExplanation>(q.ExplanationJson) ?? new(""),
                ContentHash=q.ContentHash, SealedAt=q.SealedAt, CreatedByUserId=q.CreatedBy,
                CreatedByName=names.GetValueOrDefault(q.CreatedBy) ?? "", ReviewedByUserId=review?.ReviewerId,
                ReviewedByName=review is not null ? names.GetValueOrDefault(review.ReviewerId) : null,
                ReviewNotes=review?.Comment, UpdatedAt=q.UpdatedAt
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
                GroupKey=first?.GroupKey ?? "", GroupName=first?.GroupName ?? "", TargetCefr=levels.Length == 1 ? levels[0] : null,
                ReviewStatus=s.ReviewStatus == "Approved" ? "Approved" : "Draft", EligibilityStatus=s.EligibilityStatus,
                OriginKind=first?.OriginKind ?? "Manual", ContentJobId=first?.ContentJobId,
                SourceDocumentName=first?.SourceDocumentName, SourceSegmentSnippet=first?.SourceSegmentSnippet,
                PrimaryObjectiveId=first?.PrimaryObjectiveId, PrimaryObjectiveCode=first?.PrimaryObjectiveCode,
                PrimaryObjectiveName=first?.PrimaryObjectiveName, TopicIds=children.SelectMany(q => q.TopicIds).Distinct().ToArray(),
                TopicNames=children.SelectMany(q => q.TopicNames).Distinct().ToArray(),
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
