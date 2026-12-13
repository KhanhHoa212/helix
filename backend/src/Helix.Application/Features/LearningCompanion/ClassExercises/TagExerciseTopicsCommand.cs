using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiFeedback.Helpers;
using Helix.Application.Features.Exercises;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace Helix.Application.Features.LearningCompanion.ClassExercises;

/// <summary>What tagging one exercise did.</summary>
public enum ExerciseTopicTagOutcome
{
    /// <summary>Nothing to do: the table is not there yet, or the exercise is not published.</summary>
    Skipped,
    /// <summary>The exercise has no questions.</summary>
    Empty,
    /// <summary>Every question was already tagged as it is now; the rows were only confirmed.</summary>
    Unchanged,
    Tagged,
    /// <summary>The AI call failed: nothing was saved, so the next pass tries again.</summary>
    Failed,
}

/// <summary>Tags the questions of one published class exercise with learning topics (learning-profile plan, slice 4.3). Run by a background job.</summary>
public sealed record TagExerciseTopicsCommand(long AssignmentId) : IRequest<ExerciseTopicTagOutcome>;

public sealed class TagExerciseTopicsCommandHandler(
    IApplicationDbContext db,
    IExerciseTopicTagger tagger,
    IDateTimeService clock,
    ILogger<TagExerciseTopicsCommandHandler>? logger = null) : IRequestHandler<TagExerciseTopicsCommand, ExerciseTopicTagOutcome>
{
    public async Task<ExerciseTopicTagOutcome> Handle(TagExerciseTopicsCommand request, CancellationToken cancellationToken)
    {
        if (!await db.HasExerciseTopicSchemaAsync(cancellationToken)) return ExerciseTopicTagOutcome.Skipped;
        var draftJson = await db.AssignmentExercises.AsNoTracking()
            .Where(e => e.AssignmentId == request.AssignmentId && e.Status == "approved" && e.DraftJson != null &&
                        e.Assignment.Status != AssignmentStatus.Draft)
            .Select(e => e.DraftJson)
            .FirstOrDefaultAsync(cancellationToken);
        if (draftJson is null) return ExerciseTopicTagOutcome.Skipped;

        var questions = ExerciseJson.Draft(draftJson).Questions
            .Select(q => (Question: q, Hash: QuestionHasher.ComputeHash(q)))
            .ToList();
        if (questions.Count == 0) return ExerciseTopicTagOutcome.Empty;

        var rows = await db.ExerciseQuestionTopics
            .Where(t => t.AssignmentId == request.AssignmentId)
            .ToListAsync(cancellationToken);
        var rowOf = rows.ToDictionary(r => r.QuestionId, StringComparer.Ordinal);
        bool Current(string id, string hash) => rowOf.TryGetValue(id, out var row) && row.QuestionHash == hash;

        var toTag = questions
            .Where(q => ClassExerciseTopics.IsServerGraded(q.Question.Kind) && !Current(q.Question.Id, q.Hash))
            .Select(q => ClassExerciseTopics.ForTagger(q.Question))
            .ToList();

        var topics = new Dictionary<string, string?>(StringComparer.Ordinal);
        string? model = null;
        foreach (var batch in toTag.Chunk(ClassExerciseTopics.MaxQuestionsPerCall))
        {
            var tagging = await tagger.TagAsync(batch, cancellationToken);
            if (!tagging.Succeeded)
            {
                logger?.LogWarning("Class exercise {AssignmentId}: topic tagging failed ({ErrorCode}); it will be tried again.",
                    request.AssignmentId, tagging.ErrorCode);
                return ExerciseTopicTagOutcome.Failed;
            }
            model = tagging.Model;
            foreach (var (id, code) in tagging.Topics!) topics[id] = code;
        }

        var now = new DateTimeOffset(DateTime.SpecifyKind(clock.UtcNow, DateTimeKind.Utc));
        var present = questions.Select(q => q.Question.Id).ToHashSet(StringComparer.Ordinal);
        foreach (var gone in rows.Where(r => !present.Contains(r.QuestionId))) db.ExerciseQuestionTopics.Remove(gone);
        foreach (var (question, hash) in questions)
        {
            if (Current(question.Id, hash))
            {
                rowOf[question.Id].CheckedAt = now;
                continue;
            }
            var graded = ClassExerciseTopics.IsServerGraded(question.Kind);
            if (!rowOf.TryGetValue(question.Id, out var row))
            {
                row = new ExerciseQuestionTopic { AssignmentId = request.AssignmentId, QuestionId = question.Id };
                db.ExerciseQuestionTopics.Add(row);
                rowOf[question.Id] = row;
            }
            row.QuestionHash = hash;
            row.TopicCode = graded ? topics.GetValueOrDefault(question.Id) : null;
            row.Model = graded ? model : null;
            row.CheckedAt = now;
        }

        await db.SaveChangesAsync(cancellationToken);
        return toTag.Count == 0 ? ExerciseTopicTagOutcome.Unchanged : ExerciseTopicTagOutcome.Tagged;
    }
}
