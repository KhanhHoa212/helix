using Helix.Domain.Enums;

namespace Helix.Application.Features.Assessments;

/// <summary>
/// Pure auto-grading engine (v1: objective only, all-or-nothing, no negative marking).
/// Kept static for unit testing without database.
/// </summary>
public static class AssessmentScoring
{
    public sealed record QuestionGradeInput(
        long QuestionId,
        int SkillAreaId,
        QuestionType Type,
        decimal Points,
        IReadOnlySet<long> CorrectOptionIds,
        IReadOnlySet<long> SelectedOptionIds);

    public sealed record QuestionGradeResult(bool IsCorrect, decimal ScoreAwarded);

    public static QuestionGradeResult GradeQuestion(QuestionGradeInput input)
    {
        var isCorrect = input.CorrectOptionIds.SetEquals(input.SelectedOptionIds)
            && input.SelectedOptionIds.Count > 0;
        return new QuestionGradeResult(isCorrect, isCorrect ? input.Points : 0m);
    }

    public static CourseLevel MapToLevel(decimal percent, decimal elementaryThreshold, decimal intermediateThreshold)
    {
        if (percent >= intermediateThreshold)
        {
            return CourseLevel.Intermediate;
        }

        if (percent >= elementaryThreshold)
        {
            return CourseLevel.Elementary;
        }

        return CourseLevel.Beginner;
    }

    /// <summary>
    /// Splits each CourseLevel bucket in half to form 6 CEFR bands.
    /// With defaults (40/70): A1 &lt;20, A2 20-40, B1 40-55, B2 55-70, C1 70-85, C2 ≥85.
    /// </summary>
    public static CefrLevel MapToCefr(decimal percent, decimal elementaryThreshold, decimal intermediateThreshold)
    {
        var midLow = (elementaryThreshold + intermediateThreshold) / 2;
        var midHigh = (intermediateThreshold + 100) / 2;

        if (percent >= midHigh)
        {
            return CefrLevel.C2;
        }

        if (percent >= intermediateThreshold)
        {
            return CefrLevel.C1;
        }

        if (percent >= midLow)
        {
            return CefrLevel.B2;
        }

        if (percent >= elementaryThreshold)
        {
            return CefrLevel.B1;
        }

        if (percent >= elementaryThreshold / 2)
        {
            return CefrLevel.A2;
        }

        return CefrLevel.A1;
    }

    public static decimal ToPercent(decimal total, decimal max)
    {
        if (max <= 0)
        {
            return 0m;
        }

        return Math.Round(total / max * 100, 2);
    }
}
