using System.Text.Json;
using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.Application.Features.Assessments.DTOs;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Assessments.Commands.SubmitAttempt;

public class SubmitAttemptCommandHandler : IRequestHandler<SubmitAttemptCommand, AttemptResultDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;

    public SubmitAttemptCommandHandler(IApplicationDbContext context, ICurrentUserService currentUser)
    {
        _context = context;
        _currentUser = currentUser;
    }

    public async Task<AttemptResultDto> Handle(SubmitAttemptCommand request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);

        var attempt = await _context.AssessmentAttempts
            .Include(t => t.Answers)
            .FirstOrDefaultAsync(t => t.Id == request.AttemptId, cancellationToken);

        if (attempt is null)
        {
            throw new NotFoundException("Attempt", request.AttemptId);
        }

        if (attempt.StudentId != actor.Id)
        {
            throw new ForbiddenAccessException("You may only submit your own attempt.");
        }

        if (attempt.Status is AttemptStatus.Graded or AttemptStatus.Submitted)
        {
            throw new ConflictException("This attempt has already been submitted.");
        }

        var assessment = await _context.Assessments.AsNoTracking()
            .Where(a => a.Id == attempt.AssessmentId)
            .Select(a => new
            {
                a.Id, a.Purpose, a.ElementaryThreshold, a.IntermediateThreshold,
                a.TimeLimitMinutes, a.RevealAnswersAfter
            })
            .SingleAsync(cancellationToken);

        var items = await (
            from aq in _context.AssessmentQuestions.AsNoTracking()
            join q in _context.Questions.AsNoTracking() on aq.QuestionId equals q.Id
            where aq.AssessmentId == attempt.AssessmentId && q.IsActive
            select new
            {
                q.Id, q.SkillAreaId, q.Type,
                Points = aq.PointsOverride ?? q.Points,
                CorrectIds = _context.QuestionOptions.AsNoTracking()
                    .Where(o => o.QuestionId == q.Id && o.IsCorrect)
                    .Select(o => o.Id)
                    .ToList()
            })
            .ToListAsync(cancellationToken);

        var answersByQuestion = attempt.Answers.ToDictionary(a => a.QuestionId);
        decimal total = 0;
        var skillAgg = new Dictionary<int, (decimal Earned, decimal Max)>();

        foreach (var item in items)
        {
            HashSet<long> selected = new();
            if (answersByQuestion.TryGetValue(item.Id, out var saved))
            {
                try
                {
                    var parsed = JsonSerializer.Deserialize<List<long>>(saved.SelectedOptionIds) ?? new();
                    selected = parsed.ToHashSet();
                }
                catch (JsonException) { selected = new(); }
            }

            var grade = AssessmentScoring.GradeQuestion(new AssessmentScoring.QuestionGradeInput(
                item.Id, item.SkillAreaId, item.Type, item.Points,
                item.CorrectIds.ToHashSet(), selected));

            total += grade.ScoreAwarded;

            if (answersByQuestion.TryGetValue(item.Id, out var row))
            {
                row.IsCorrect = grade.IsCorrect;
                row.ScoreAwarded = grade.ScoreAwarded;
            }
            else
            {
                _context.AttemptAnswers.Add(new AttemptAnswer
                {
                    AttemptId = attempt.Id,
                    QuestionId = item.Id,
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
        var level = AssessmentScoring.MapToLevel(percent, assessment.ElementaryThreshold, assessment.IntermediateThreshold);
        var cefr = AssessmentScoring.MapToCefr(percent, assessment.ElementaryThreshold, assessment.IntermediateThreshold);

        var expired = attempt.StartedAt.AddMinutes(assessment.TimeLimitMinutes) < DateTimeOffset.UtcNow;
        attempt.TotalScore = total;
        attempt.MaxScore = max;
        attempt.Percent = percent;
        attempt.SubmittedAt = DateTimeOffset.UtcNow;
        attempt.Status = expired ? AttemptStatus.Expired : AttemptStatus.Submitted;

        // Grade immediately (v1: objective only).
        attempt.Status = AttemptStatus.Graded;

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
            UsedForMatching = assessment.Purpose == AssessmentPurpose.Placement
        };
        _context.AssessmentResults.Add(result);

        await _context.SaveChangesAsync(cancellationToken);

        var revealed = assessment.Purpose == AssessmentPurpose.Practice
            || (assessment.RevealAnswersAfter.HasValue && assessment.RevealAnswersAfter <= DateTimeOffset.UtcNow);

        return new AttemptResultDto(attempt.Id, attempt.AssessmentId, total, max, percent, level, cefr, skillScores, revealed);
    }
}
