using System.Text.Json;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.AdaptivePlacement;
using Helix.Application.Features.AiPractice.DTOs;
using Helix.Application.Features.LearningCompanion;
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
    public static async Task<ProficiencyEvidence> ReadAsync(IApplicationDbContext db, long studentId, DateTimeOffset now, CancellationToken ct)
    {
        var memory = await db.StudentAiMemories.AsNoTracking()
            .Where(m => m.StudentId == studentId)
            .Select(m => new { m.SkillMasteryJson, m.LearningMemoryJson })
            .FirstOrDefaultAsync(ct);
        var state = LearningStateReader.Read(memory?.SkillMasteryJson);
        var weaknesses = Read<LearningMemoryPayload>(memory?.LearningMemoryJson)?.ActiveWeaknesses ?? [];

        // Finished placement tests that saved a result, newest first. A cancelled test saves none.
        var tests = await (from estimate in db.ResultEstimates.AsNoTracking()
                join attempt in db.AssessmentAttempts.AsNoTracking() on estimate.AttemptId equals attempt.Id
                where attempt.StudentId == studentId && estimate.IsCurrent && attempt.Status == AttemptStatus.Graded &&
                      AdaptivePlacementPolicy.SupportedAlgorithms.Contains(estimate.MethodVersion)
                orderby estimate.CreatedAt descending, estimate.Id descending
                select new { estimate.AttemptId, estimate.CreatedAt })
            .ToListAsync(ct);
        var window = tests.Take(ProficiencyEvidenceRules.TestWindow).Select(t => t.AttemptId).ToList();

        var areas = await db.SkillAreas.AsNoTracking().Select(a => new { a.Id, a.Name }).ToListAsync(ct);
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
                        question.SkillAreaId, question.TargetCefr, Label = label == null ? null : label.Label,
                        evaluation.EarnedPoints, item.MaxPointsSnapshot
                    })
                .ToListAsync(ct);
            answers = rows.Select(r => new AnsweredItem(skillOf.GetValueOrDefault(r.SkillAreaId, "Other"), r.TargetCefr, r.Label,
                    r.MaxPointsSnapshot > 0 && r.EarnedPoints >= r.MaxPointsSnapshot))
                .ToList();
        }

        var feedback = await db.Grades.AsNoTracking()
            .Where(g => g.IsCurrent && g.Feedback != "" && g.Submission.StudentId == studentId && g.Submission.Status == SubmissionStatus.Returned)
            .OrderByDescending(g => g.GradedAt).ThenByDescending(g => g.Id)
            .Select(g => new { g.Feedback, g.GradedAt })
            .FirstOrDefaultAsync(ct);

        var since = now.AddDays(-ProficiencyEvidenceRules.ActivityDays);
        var activity = new ActivityEvidence(
            await db.AiPracticeSessions.AsNoTracking().CountAsync(s => s.StudentId == studentId && s.CreatedAt >= since, ct),
            await db.ListeningQuizAttempts.AsNoTracking().CountAsync(a => a.StudentId == studentId && a.CreatedAt >= since, ct),
            await db.DictationGameAttempts.AsNoTracking().CountAsync(a => a.StudentId == studentId && a.CompletedAt >= since, ct));

        var profile = await db.LearningProfiles.AsNoTracking()
            .Where(p => p.StudentId == studentId)
            .Select(p => new { p.LearningGoals, p.TargetSkills })
            .FirstOrDefaultAsync(ct);

        return ProficiencyEvidenceRules.Build(new ProficiencyEvidenceInput(
            state, tests.Select(t => t.CreatedAt).ToList(), answers, weaknesses, feedback?.Feedback, feedback?.GradedAt, activity,
            LearningProfileText.Goals(profile?.LearningGoals),
            LearningProfileText.TargetSkills(profile?.TargetSkills, areas.Select(a => (a.Id, a.Name))),
            now));
    }

    /// <summary>The companion skill a skill area stands for; a combined area keeps its own name, since an answer there is about both.</summary>
    private static string SkillName(string areaName)
    {
        var shares = CompanionSkills.FromSkillArea(areaName);
        return shares.Count == 1 ? shares[0].Skill : areaName;
    }

    private static T? Read<T>(string? json) where T : class
    {
        if (string.IsNullOrWhiteSpace(json)) return null;
        try { return JsonSerializer.Deserialize<T>(json, new JsonSerializerOptions { PropertyNameCaseInsensitive = true }); }
        catch (JsonException) { return null; }
    }
}
