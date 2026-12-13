using System.Text.Json;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.AiFeedback.Helpers;
using Helix.Application.Features.Exercises;
using Helix.Application.Features.Exercises.DTOs;
using Helix.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.LearningCompanion.ClassExercises;

/// <summary>
/// What a returned class exercise says about the student (learning-profile plan, slice 4.3; decision D1 as changed on 2026-12-13): never
/// the mentor's total, only the questions the server graded that carry a topic, read when the mentor returns the grade (the student can no
/// longer withdraw it and the answers are final). One row per skill (scored from three answers up, otherwise engagement only) and one
/// topic row per topic with its answers, like a mistake review. A question edited after it was tagged counts only once it is tagged again.
/// The exercise's questions are read only when it has tags: most returns (essays, files, untagged exercises) cost one small read.
/// </summary>
public static class ClassExerciseEvidence
{
    public static async Task<IReadOnlyList<LearningEvidenceDraft>> ForAsync(
        IApplicationDbContext db, Submission submission, DateTimeOffset now, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(submission.ExerciseAnswersJson)) return [];
        if (!await db.HasExerciseTopicSchemaAsync(ct)) return [];

        var tags = await db.ExerciseQuestionTopics.AsNoTracking()
            .Where(t => t.AssignmentId == submission.AssignmentId && t.TopicCode != null)
            .Select(t => new { t.QuestionId, t.QuestionHash, t.TopicCode })
            .ToListAsync(ct);
        if (tags.Count == 0) return [];
        // Only the questions: the exercise row also holds the source file's pages, which can be large.
        var draftJson = await db.AssignmentExercises.AsNoTracking()
            .Where(x => x.AssignmentId == submission.AssignmentId)
            .Select(x => x.DraftJson)
            .FirstOrDefaultAsync(ct);
        if (draftJson is null) return [];

        IReadOnlyList<ExerciseQuestionDto> questions;
        ExerciseDetailedEvaluationDto evaluation;
        try
        {
            questions = ExerciseJson.Draft(draftJson).Questions;
            evaluation = ExerciseRules.EvaluateDetailed(questions, ExerciseJson.Read<List<ExerciseAnswerDto>>(submission.ExerciseAnswersJson));
        }
        catch (Exception error) when (error is JsonException or ValidationException)
        {
            // Answers the rules no longer accept (the exercise changed after the student answered) say nothing reliable.
            return [];
        }

        var tagOf = tags.ToDictionary(t => t.QuestionId, StringComparer.Ordinal);
        var correctOf = evaluation.QuestionEvaluations.ToDictionary(e => e.QuestionId, e => e.IsCorrect, StringComparer.Ordinal);
        var answered = questions
            .Where(q => ClassExerciseTopics.IsServerGraded(q.Kind) && correctOf.GetValueOrDefault(q.Id) is not null)
            .Select(q => (Question: q, Topic: tagOf.TryGetValue(q.Id, out var tag) && tag.QuestionHash == QuestionHasher.ComputeHash(q)
                ? LearningTopics.Find(tag.TopicCode)
                : null))
            .Where(a => ClassExerciseTopics.IsTaggable(a.Topic?.Code))
            .Select(a => (Topic: a.Topic!, Correct: correctOf[a.Question.Id] == true))
            .ToList();
        if (answered.Count == 0) return [];

        var studentId = submission.StudentId;
        var occurredAt = submission.SubmittedAt ?? now;
        var sourceRef = $"exercise:{submission.Id}";
        var skills = answered
            .GroupBy(a => a.Topic.Skill, StringComparer.Ordinal)
            .OrderBy(g => g.Key, StringComparer.Ordinal)
            .Select(g => LearningActivity.Practice(
                studentId,
                EvidenceSources.ClassExercise,
                sourceRef,
                g.Key,
                answered: g.Count(),
                correct: g.Count(a => a.Correct),
                occurredAt,
                $"class-exercise:{submission.Id}:{g.Key}",
                new { answered = g.Count(), correct = g.Count(a => a.Correct), assignment = submission.AssignmentId }));
        var topics = answered
            .GroupBy(a => a.Topic.Code, StringComparer.Ordinal)
            .OrderBy(g => g.Key, StringComparer.Ordinal)
            .Select(g => new LearningEvidenceDraft(
                studentId,
                EvidenceSources.ClassExercise,
                $"{sourceRef}:{g.Key}",
                g.First().Topic.Skill,
                EvidenceFinality.Engagement,
                null,
                occurredAt,
                $"class-exercise:{submission.Id}:topic:{g.Key}",
                DetailTag: g.Key,
                DetailJson: JsonSerializer.Serialize(new { answered = g.Count(), correct = g.Count(a => a.Correct) }, LearningStateWriter.Json)));
        return [.. skills, .. topics];
    }
}
