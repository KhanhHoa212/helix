using System.Text.Json;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.AdaptivePlacement;
using Helix.Application.Features.AiPractice.Common;
using Helix.Application.Features.AiPractice.DTOs;
using Helix.Application.Features.LearningCompanion;
using Helix.Application.Features.LearningCompanion.Recommendations;
using Helix.Application.Features.SelfStudy;
using Helix.Application.Features.StudentProfile;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.ProficiencySummary;

/// <summary>
/// Reads what <see cref="ProficiencyEvidenceRules.Build"/> needs for one student. Read only, and it never calls an AI. The caller has already
/// checked who may read whose evidence.
/// </summary>
public static class ProficiencyEvidenceReader
{
    /// <param name="bankCache">The self-study bank cache the Learning Hub uses, so the studiable skills are read the same way.</param>
    /// <param name="retakeCooldown">The configured wait before a new placement test; null means the built-in default.</param>
    public static async Task<ProficiencyEvidence> ReadAsync(IApplicationDbContext db, long studentId, DateTimeOffset now, CancellationToken ct,
        SelfStudyBankCache? bankCache = null, TimeSpan? retakeCooldown = null)
    {
        // The student's own small rows in one statement: the database is remote, and each round trip costs more than these reads.
        var since = now.AddDays(-ProficiencyEvidenceRules.ActivityDays);
        var own = await db.Users.AsNoTracking()
            .Where(u => u.Id == studentId)
            .Select(u => new
            {
                Memory = db.StudentAiMemories.Where(m => m.StudentId == studentId)
                    .Select(m => new { m.SkillMasteryJson, m.LearningMemoryJson }).FirstOrDefault(),
                Feedback = db.Grades
                    .Where(g => g.IsCurrent && g.Feedback != "" && g.Submission.StudentId == studentId &&
                                g.Submission.Status == SubmissionStatus.Returned)
                    .OrderByDescending(g => g.GradedAt).ThenByDescending(g => g.Id)
                    .Select(g => new { g.Feedback, g.GradedAt })
                    .FirstOrDefault(),
                Practice = db.AiPracticeSessions.Count(s => s.StudentId == studentId && s.CreatedAt >= since),
                Listening = db.ListeningQuizAttempts.Count(a => a.StudentId == studentId && a.CreatedAt >= since),
                Dictation = db.DictationGameAttempts.Count(a => a.StudentId == studentId && a.CompletedAt >= since),
                Profile = db.LearningProfiles.Where(p => p.StudentId == studentId)
                    .Select(p => new { p.LearningGoals, p.TargetSkills }).FirstOrDefault(),
            })
            .FirstOrDefaultAsync(ct);
        var memory = own?.Memory;
        var state = LearningStateReader.Read(memory?.SkillMasteryJson);
        // The open mistakes, the one to practise first first (as the speaking partner orders them, plan slice 2.3): each by its shared
        // topic and one example. The rule tag Gemini wrote on a mistake is an internal code and is never passed on.
        var spoken = (Read<LearningMemoryPayload>(memory?.LearningMemoryJson)?.RecordedMistakes ?? [])
            .OfType<AiRecordedMistakeItem>()
            .Where(m => !MistakeMastery.IsMastered(m))
            .OrderByDescending(m => MistakeMastery.Priority(m, now))
            .ThenByDescending(MistakeMastery.LastSeen)
            .ThenBy(m => m.Id, StringComparer.Ordinal)
            .Select(m =>
            {
                var example = m.Examples.FirstOrDefault() ?? new AiMistakeExample(m.OriginalExcerpt, m.CorrectedExcerpt);
                return new SpokenMistake(MistakeTopic.Of(m), example.Original, example.Corrected);
            })
            .ToList();

        // Finished placement tests that saved a result, newest first. A cancelled test saves none.
        var tests = await (from estimate in db.ResultEstimates.AsNoTracking()
                join attempt in db.AssessmentAttempts.AsNoTracking() on estimate.AttemptId equals attempt.Id
                where attempt.StudentId == studentId && estimate.IsCurrent && attempt.Status == AttemptStatus.Graded &&
                      AdaptivePlacementPolicy.SupportedAlgorithms.Contains(estimate.MethodVersion)
                orderby estimate.CreatedAt descending, estimate.Id descending
                select new { estimate.AttemptId, estimate.CreatedAt, estimate.EstimatedCefr, estimate.MethodVersion })
            .ToListAsync(ct);
        var window = tests.Take(ProficiencyEvidenceRules.TestWindow).Select(t => t.AttemptId).ToList();
        // The overall level the profile shows: the same rule over the same results (a lower newest test waits for a second one).
        var overall = CurrentLevelRule.Resolve(tests.Select(t => new LevelResult(t.AttemptId, t.CreatedAt, t.EstimatedCefr,
            AdaptivePlacementPolicy.KindOf(t.MethodVersion) == AdaptivePlacementPolicy.AlgorithmKind.V3))).Confirmed;

        var areas = await SelfStudyBankReads.SkillAreasAsync(db, bankCache, ct);
        var skillOf = areas.ToDictionary(a => a.Id, a => SkillName(a.Name));

        List<AnsweredItem> answers = [];
        if (window.Count > 0)
        {
            var rows = await (from block in db.DeliveryBlocks.AsNoTracking()
                    join item in db.DeliveryItems.AsNoTracking() on block.Id equals item.BlockId
                    join response in db.DeliveryResponses.AsNoTracking() on item.Id equals response.DeliveryItemId
                    join evaluation in db.ResponseEvaluations.AsNoTracking() on response.Id equals evaluation.ResponseId
                    join question in db.QuestionContentVersions.AsNoTracking() on item.QuestionVersionId equals question.Id
                    from label in db.QuestionDetailLabels.AsNoTracking().Where(l => l.QuestionId == question.QuestionId).DefaultIfEmpty()
                    where block.AssessmentAttemptId != null && window.Contains(block.AssessmentAttemptId.Value) &&
                          evaluation.IsCurrent && evaluation.State == "Published"
                    orderby block.AssessmentAttemptId, block.SequenceNo, item.SequenceNo
                    select new
                    {
                        ItemId = item.Id, AttemptId = block.AssessmentAttemptId!.Value, VersionId = question.Id, question.Prompt,
                        question.SkillAreaId, question.TargetCefr, Label = label == null ? null : label.Label,
                        evaluation.EarnedPoints, item.MaxPointsSnapshot, response.ResponsePayloadJson
                    })
                .ToListAsync(ct);
            // The options of those questions, so an example can say what the student chose and what was right.
            var versionIds = rows.Select(r => r.VersionId).Distinct().ToList();
            var options = (await db.QuestionVersionOptions.AsNoTracking()
                    .Where(o => versionIds.Contains(o.QuestionVersionId))
                    .Select(o => new { o.QuestionVersionId, o.OptionKey, o.Content, o.IsCorrect, o.DisplayOrder })
                    .ToListAsync(ct))
                .GroupBy(o => o.QuestionVersionId).ToDictionary(g => g.Key, g => g.OrderBy(o => o.DisplayOrder).ToList());
            var order = window.Select((id, index) => (id, index)).ToDictionary(x => x.id, x => x.index);
            answers = rows.Select(r =>
                {
                    var choices = options.GetValueOrDefault(r.VersionId) ?? [];
                    var selected = SelectedKeys(r.ResponsePayloadJson);
                    string? Join(IEnumerable<string> texts) { var list = texts.ToList(); return list.Count == 0 ? null : string.Join(" / ", list); }
                    return new AnsweredItem(skillOf.GetValueOrDefault(r.SkillAreaId, "Other"), r.TargetCefr, r.Label,
                        r.MaxPointsSnapshot > 0 && r.EarnedPoints >= r.MaxPointsSnapshot, r.ItemId, r.Prompt,
                        Join(choices.Where(o => selected.Contains(o.OptionKey)).Select(o => o.Content)),
                        Join(choices.Where(o => o.IsCorrect).Select(o => o.Content)),
                        order.GetValueOrDefault(r.AttemptId));
                })
                .ToList();
        }

        var feedback = own?.Feedback;
        // Both listening modes count: a quiz and a dictation of a video. Dictations are read apart, only once their table is there
        // (a database that does not have it yet would fail the whole statement above).
        var dictated = await db.HasListeningDictationSchemaAsync(ct)
            ? await db.ListeningDictationAttempts.CountAsync(a => a.StudentId == studentId && a.CreatedAt >= since, ct)
            : 0;
        var profile = own?.Profile;
        var targetSkills = LearningProfileText.TargetSkills(profile?.TargetSkills, areas.Select(a => (a.Id, a.Name)));

        // The AI review's priority skill is the Learning Hub's main recommendation: the same planner, fed by the same reader. The same read
        // also gives the practice behind the Hub's topics and the self-study sets, so the review sees them without another round trip.
        var snapshot = await RecommendationInputReader.ReadSnapshotAsync(
            db, studentId, now, RecommendationPolicy.Default, ct, bankCache, retakeCooldown);
        var topPlan = snapshot.Items.FirstOrDefault();
        var recommendedFocus = topPlan is null
            ? null
            : new RecommendedFocusEvidence(topPlan.Kind.ToString(), topPlan.Reason.ToString(), topPlan.Skill, topPlan.DetailTag);
        // Answers outside the placement test (that one is read above, answer by answer): self-study, mistake reviews, class exercises.
        var practice = snapshot.Input.WeakTopics
            .Select(t => new PracticeTopicInput(t.Topic.Skill, t.Topic.Code,
                t.SelfStudy.Correct + t.Workout.Correct + t.ClassExercise.Correct,
                t.SelfStudy.Answered + t.Workout.Answered + t.ClassExercise.Answered))
            .Where(t => t.Total > 0)
            .ToList();
        var selfStudySets = snapshot.Sessions.Practiced.SelectMany(sessions => sessions).Count(s => s.EndedAt >= since);
        var activity = new ActivityEvidence(own?.Practice ?? 0, (own?.Listening ?? 0) + dictated, own?.Dictation ?? 0, selfStudySets);

        return ProficiencyEvidenceRules.Build(new ProficiencyEvidenceInput(
            state, tests.Select(t => t.CreatedAt).ToList(), answers, spoken, feedback?.Feedback, feedback?.GradedAt, activity,
            LearningProfileText.Goals(profile?.LearningGoals),
            targetSkills,
            now,
            recommendedFocus)
        {
            OverallLevel = overall,
            Practice = practice,
        });
    }

    /// <summary>The companion skill a skill area stands for; a combined area keeps its own name, since an answer there is about both.</summary>
    private static string SkillName(string areaName)
    {
        var shares = CompanionSkills.FromSkillArea(areaName);
        return shares.Count == 1 ? shares[0].Skill : areaName;
    }

    /// <summary>The option keys a stored placement answer chose (<c>{"selectedKeys":[...]}</c>); none when it cannot be read.</summary>
    private static HashSet<string> SelectedKeys(string? payload)
    {
        try
        {
            using var document = JsonDocument.Parse(string.IsNullOrWhiteSpace(payload) ? "{}" : payload);
            foreach (var property in document.RootElement.EnumerateObject())
                if (property.NameEquals("selectedKeys") || property.Name.Equals("SelectedKeys", StringComparison.OrdinalIgnoreCase))
                    return property.Value.ValueKind == JsonValueKind.Array
                        ? property.Value.EnumerateArray().Where(k => k.ValueKind == JsonValueKind.String).Select(k => k.GetString()!).ToHashSet()
                        : [];
        }
        catch (JsonException) { }
        return [];
    }

    private static T? Read<T>(string? json) where T : class
    {
        if (string.IsNullOrWhiteSpace(json)) return null;
        try { return JsonSerializer.Deserialize<T>(json, new JsonSerializerOptions { PropertyNameCaseInsensitive = true }); }
        catch (JsonException) { return null; }
    }
}
