using System.Text.Json;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Assessments.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Assessments;

/// <summary>
/// Shared grading core used by final submit and multistage submit.
/// </summary>
internal sealed record GradeItem(
    long QuestionId,
    int SkillAreaId,
    QuestionType Type,
    decimal Points,
    HashSet<long> CorrectIds);

internal sealed record GradePolicy(
    decimal ElementaryThreshold,
    decimal IntermediateThreshold,
    AssessmentPurpose Purpose,
    DateTimeOffset? RevealAnswersAfter,
    int TimeLimitMinutes);

internal static class AttemptGrader
{
    public static async Task<IReadOnlyList<GradeItem>> LoadItemsAsync(
        IApplicationDbContext context,
        long assessmentId,
        IEnumerable<long>? onlyQuestionIds,
        CancellationToken cancellationToken)
    {
        var filter = onlyQuestionIds?.ToHashSet();

        return await (
            from aq in context.AssessmentQuestions.AsNoTracking()
            join q in context.Questions.AsNoTracking() on aq.QuestionId equals q.Id
            where aq.AssessmentId == assessmentId && q.IsActive
                && (filter == null || filter.Contains(q.Id))
            select new
            {
                q.Id, q.SkillAreaId, q.Type,
                Points = aq.PointsOverride ?? q.Points,
                CorrectIds = context.QuestionOptions.AsNoTracking()
                    .Where(o => o.QuestionId == q.Id && o.IsCorrect)
                    .Select(o => o.Id)
                    .ToList()
            })
            .ToListAsync(cancellationToken)
            .ContinueWith(t => (IReadOnlyList<GradeItem>)t.Result
                .Select(x => new GradeItem(x.Id, x.SkillAreaId, x.Type, x.Points, x.CorrectIds.ToHashSet()))
                .ToList(), cancellationToken);
    }

    public static HashSet<long> ParseSelected(string json)
    {
        try
        {
            return (JsonSerializer.Deserialize<List<long>>(json) ?? new()).ToHashSet();
        }
        catch (JsonException)
        {
            return new();
        }
    }

    public static decimal StagePercent(
        IReadOnlyList<GradeItem> items,
        IReadOnlyDictionary<long, HashSet<long>> selectedByQuestion)
    {
        decimal earned = 0, max = 0;
        foreach (var item in items)
        {
            selectedByQuestion.TryGetValue(item.QuestionId, out var selected);
            var grade = AssessmentScoring.GradeQuestion(new AssessmentScoring.QuestionGradeInput(
                item.QuestionId, item.SkillAreaId, item.Type, item.Points,
                item.CorrectIds, selected ?? new HashSet<long>()));
            earned += grade.ScoreAwarded;
            max += item.Points;
        }

        return AssessmentScoring.ToPercent(earned, max);
    }

    /// <summary>
    /// Grades items, persists per-answer grades, finalizes the attempt and stores the result snapshot.
    /// </summary>
    public static async Task<AttemptResultDto> FinalizeAsync(
        IApplicationDbContext context,
        AssessmentAttempt attempt,
        IReadOnlyList<GradeItem> items,
        GradePolicy policy,
        CancellationToken cancellationToken,
        bool expired = false)
    {
        var answersByQuestion = attempt.Answers.ToDictionary(a => a.QuestionId);
        decimal total = 0;
        var skillAgg = new Dictionary<int, (decimal Earned, decimal Max)>();

        foreach (var item in items)
        {
            answersByQuestion.TryGetValue(item.QuestionId, out var saved);
            var selected = saved is null ? new HashSet<long>() : ParseSelected(saved.SelectedOptionIds);

            var grade = AssessmentScoring.GradeQuestion(new AssessmentScoring.QuestionGradeInput(
                item.QuestionId, item.SkillAreaId, item.Type, item.Points,
                item.CorrectIds, selected));

            total += grade.ScoreAwarded;

            if (saved is not null)
            {
                saved.IsCorrect = grade.IsCorrect;
                saved.ScoreAwarded = grade.ScoreAwarded;
            }
            else
            {
                context.AttemptAnswers.Add(new AttemptAnswer
                {
                    AttemptId = attempt.Id,
                    QuestionId = item.QuestionId,
                    SelectedOptionIds = "[]",
                    IsCorrect = false,
                    ScoreAwarded = 0
                });
            }

            if (!skillAgg.TryGetValue(item.SkillAreaId, out var agg))
            {
                agg = (0, 0);
            }

            skillAgg[item.SkillAreaId] = (agg.Earned + grade.ScoreAwarded, agg.Max + item.Points);
        }

        var max = items.Sum(i => i.Points);
        var percent = AssessmentScoring.ToPercent(total, max);
        var level = AssessmentScoring.MapToLevel(percent, policy.ElementaryThreshold, policy.IntermediateThreshold);
        var cefr = AssessmentScoring.MapToCefr(percent, policy.ElementaryThreshold, policy.IntermediateThreshold);

        attempt.TotalScore = total;
        attempt.MaxScore = max;
        attempt.Percent = percent;
        attempt.SubmittedAt = DateTimeOffset.UtcNow;
        attempt.Status = expired ? AttemptStatus.Expired : AttemptStatus.Graded;

        var skillScores = skillAgg.ToDictionary(
            kv => kv.Key,
            kv => new SkillScoreDto(kv.Value.Earned, kv.Value.Max, AssessmentScoring.ToPercent(kv.Value.Earned, kv.Value.Max)));

        var result = new AssessmentResult
        {
            AttemptId = attempt.Id,
            AssessmentId = attempt.AssessmentId,
            StudentId = attempt.StudentId,
            TotalScore = total,
            MaxScore = max,
            Percent = percent,
            SuggestedLevel = level,
            CefrLevel = cefr,
            SkillScores = JsonSerializer.Serialize(skillScores),
            UsedForMatching = policy.Purpose == AssessmentPurpose.Placement
        };
        context.AssessmentResults.Add(result);

        await context.SaveChangesAsync(cancellationToken);

        var revealed = policy.Purpose == AssessmentPurpose.Practice
            || (policy.RevealAnswersAfter.HasValue && policy.RevealAnswersAfter <= DateTimeOffset.UtcNow);

        return new AttemptResultDto(attempt.Id, attempt.AssessmentId, total, max, percent, level, cefr, skillScores, revealed);
    }
}
