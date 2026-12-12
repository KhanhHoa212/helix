using System.Text.Json;
using FluentValidation;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiPractice.Common;
using Helix.Application.Features.AiPractice.DTOs;
using Helix.Application.Features.LearningCompanion;
using Helix.Domain.Entities;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace Helix.Application.Features.AiPractice.Commands.SubmitWorkoutResults;

/// <summary>
/// The answers of a finished mistake-review set. The server grades them against the set's protected answer key: the browser only says
/// which option was chosen, never whether it was right. The result moves the reviewed mistakes toward "mastered" and goes to the learning
/// ledger (a scored row per skill and an unscored row per topic), in the same save.
/// </summary>
public sealed record SubmitWorkoutResultsCommand(
    string WorkoutToken,
    IReadOnlyList<WorkoutAnswerInput> Answers
) : IRequest<WorkoutMasteryUpdateSummaryDto>;

public sealed class SubmitWorkoutResultsCommandValidator : AbstractValidator<SubmitWorkoutResultsCommand>
{
    public SubmitWorkoutResultsCommandValidator()
    {
        RuleFor(x => x.WorkoutToken).NotEmpty().MaximumLength(WorkoutAnswers.MaxTokenLength);
        RuleFor(x => x.Answers).NotNull().Must(a => a.Count <= 20).WithMessage("Too many answers.");
        RuleForEach(x => x.Answers).ChildRules(answer =>
        {
            answer.RuleFor(a => a.QuestionId).NotEmpty().MaximumLength(40);
            answer.RuleFor(a => a.OptionId).MaximumLength(40);
        });
    }
}

public sealed class SubmitWorkoutResultsCommandHandler
    : IRequestHandler<SubmitWorkoutResultsCommand, WorkoutMasteryUpdateSummaryDto>
{
    private const string Expired = "This review set has expired. Ask for a new set.";

    /// <summary>How many applied sets are remembered. A token lives six hours, far less than this many sets.</summary>
    internal const int RememberedWorkouts = 20;

    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IDateTimeService _clock;
    private readonly IWorkoutAnswerKeyProtector _keys;
    private readonly IWorkoutFirstAnswers _firstAnswers;
    private readonly ILogger<SubmitWorkoutResultsCommandHandler>? _logger;

    public SubmitWorkoutResultsCommandHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser,
        IDateTimeService clock,
        IWorkoutAnswerKeyProtector keys,
        IWorkoutFirstAnswers firstAnswers,
        ILogger<SubmitWorkoutResultsCommandHandler>? logger = null)
    {
        _firstAnswers = firstAnswers;
        _context = context;
        _currentUser = currentUser;
        _clock = clock;
        _keys = keys;
        _logger = logger;
    }

    public async Task<WorkoutMasteryUpdateSummaryDto> Handle(
        SubmitWorkoutResultsCommand request,
        CancellationToken cancellationToken)
    {
        if (!_currentUser.IsAuthenticated || !long.TryParse(_currentUser.UserId, out var studentId))
            throw new UnauthorizedAccessException();

        // A key written for another student is treated like an expired one.
        var key = _keys.Unprotect(request.WorkoutToken);
        if (key is null || key.StudentId != studentId)
            throw new NotFoundException(Expired);

        // A question checked while the set was answered counts by its first choice, whatever the browser sends for it now.
        var results = Grade(key, FirstChoicesFirst(key, request.Answers));
        if (results.Count == 0)
        {
            return new WorkoutMasteryUpdateSummaryDto(0, 0, 0, []);
        }

        var memory = await _context.StudentAiMemories
            .FirstOrDefaultAsync(m => m.StudentId == studentId, cancellationToken);

        if (memory is null)
        {
            return new WorkoutMasteryUpdateSummaryDto(results.Count, 0, 0, []);
        }

        var now = new DateTimeOffset(_clock.UtcNow, TimeSpan.Zero);
        LearningMemoryPayload learningPayload = null!;
        List<string> newlyMasteredTags = [];

        // Runs again on a write conflict, from the row as it is then: the check that the set was already applied is part of it.
        void ApplyResults(StudentAiMemory row)
        {
            learningPayload = AiPracticeJson.Memory(row.LearningMemoryJson);
            newlyMasteredTags = [];

            // The same set sent twice changes the mistakes once: the second time only reports where they stand.
            if (learningPayload.SubmittedWorkoutIds.Contains(key.WorkoutId, StringComparer.Ordinal)) return;

            foreach (var (mistakeId, isCorrect) in results)
            {
                var mistake = learningPayload.RecordedMistakes
                    .FirstOrDefault(m => string.Equals(m.Id, mistakeId, StringComparison.OrdinalIgnoreCase));

                // A multiple-choice answer says nothing about how a sound is pronounced: only the spoken drill may change it.
                if (mistake is null || MistakeMastery.IsSound(mistake)) continue;

                if (MistakeMastery.Apply(mistake, isCorrect, now) && !string.IsNullOrWhiteSpace(mistake.GrammarRuleTag))
                {
                    newlyMasteredTags.Add(mistake.GrammarRuleTag);
                }
            }

            learningPayload.SubmittedWorkoutIds = learningPayload.SubmittedWorkoutIds
                .Prepend(key.WorkoutId)
                .Take(RememberedWorkouts)
                .ToList();

            row.LearningMemoryJson = JsonSerializer.Serialize(learningPayload);
            row.UpdatedAt = now;
        }

        // Read before the results change the list. A set sent again adds nothing: its rows' keys are already recorded.
        var evidence = Evidence(studentId, key.WorkoutId, results, AiPracticeJson.Memory(memory.LearningMemoryJson).RecordedMistakes, now);
        ApplyResults(memory);
        await LearningActivity.RecordAsync(_context, studentId, evidence,
            token => StudentAiMemoryStore.SaveAsync(_context, memory, ApplyResults, token), now, cancellationToken, _logger);

        var masteredCount = learningPayload.RecordedMistakes.Count(m =>
            string.Equals(m.MasteryStatus, "Mastered", StringComparison.OrdinalIgnoreCase));

        var reviewingCount = learningPayload.RecordedMistakes.Count(m =>
            string.Equals(m.MasteryStatus, "Reviewing", StringComparison.OrdinalIgnoreCase));

        return new WorkoutMasteryUpdateSummaryDto(
            TotalSubmitted: results.Count,
            MasteredCount: masteredCount,
            ReviewingCount: reviewingCount,
            NewlyMasteredTags: newlyMasteredTags.Distinct().ToList());
    }

    /// <summary>
    /// The set's ledger rows: one per skill its questions practised (Grammar, or Vocabulary for a word mistake), scored right answers over
    /// answers; and one per topic (plan 3.3, slice 2.4), with the topic as its detail tag. A topic row scores nothing: the skill rows keep
    /// the set's weight (scored per topic, a set would count once for every topic it touched, and a topic with fewer than three questions
    /// would not count at all), and its own record (<c>SourceRef</c>) keeps it from replacing a skill row. The topic's answers stay in its
    /// detail for <see cref="WeakTopicReader"/>. Questions about a sound, or about a mistake no longer on the list, say nothing about a skill
    /// and are left out.
    /// </summary>
    internal static List<LearningEvidenceDraft> Evidence(long studentId, string workoutId,
        IReadOnlyList<(string MistakeId, bool IsCorrect)> results, IReadOnlyList<AiRecordedMistakeItem> mistakes, DateTimeOffset now)
    {
        var reviewed = results
            .Select(result => (Mistake: mistakes.FirstOrDefault(m =>
                string.Equals(m.Id, result.MistakeId, StringComparison.OrdinalIgnoreCase)), result.IsCorrect))
            .Where(result => result.Mistake is not null && !MistakeMastery.IsSound(result.Mistake))
            .Select(result => (Mistake: result.Mistake!, result.IsCorrect))
            .ToList();

        var skills = reviewed
            .GroupBy(result => SkillOf(result.Mistake))
            .OrderBy(group => group.Key, StringComparer.Ordinal)
            .Select(group => LearningActivity.Practice(
                studentId,
                EvidenceSources.Workout,
                $"workout:{workoutId}",
                group.Key,
                answered: group.Count(),
                correct: group.Count(result => result.IsCorrect),
                now,
                $"workout:{workoutId}:{group.Key}",
                new
                {
                    answered = group.Count(),
                    correct = group.Count(result => result.IsCorrect),
                    mistakes = group.Select(result => result.Mistake.Id).Distinct(StringComparer.OrdinalIgnoreCase).Count(),
                }));

        var topics = reviewed
            .GroupBy(result => MistakeTopic.Of(result.Mistake), StringComparer.Ordinal)
            .Select(group => (Topic: LearningTopics.Find(group.Key), Results: group.ToList()))
            .Where(group => group.Topic is not null)
            .OrderBy(group => group.Topic!.Code, StringComparer.Ordinal)
            .Select(group => new LearningEvidenceDraft(
                studentId,
                EvidenceSources.Workout,
                $"workout:{workoutId}:{group.Topic!.Code}",
                group.Topic.Skill,
                EvidenceFinality.Engagement,
                null,
                now,
                $"workout:{workoutId}:topic:{group.Topic.Code}",
                DetailTag: group.Topic.Code,
                DetailJson: JsonSerializer.Serialize(
                    new { answered = group.Results.Count, correct = group.Results.Count(result => result.IsCorrect) }, LearningStateWriter.Json)));

        return [.. skills, .. topics];
    }

    private static string SkillOf(AiRecordedMistakeItem mistake) =>
        string.Equals(mistake.MistakeType, "Vocabulary", StringComparison.OrdinalIgnoreCase)
            ? CompanionSkills.Vocabulary
            : CompanionSkills.Grammar;

    /// <summary>The answers with each checked question's first choice ahead of what was sent for it, so <see cref="Grade"/> takes it.</summary>
    private List<WorkoutAnswerInput> FirstChoicesFirst(WorkoutAnswerKey key, IReadOnlyList<WorkoutAnswerInput>? answers) =>
    [
        .. key.Questions
            .Select(q => (q.QuestionId, First: _firstAnswers.FirstChoice(key.WorkoutId, q.QuestionId)))
            .Where(q => q.First is not null)
            .Select(q => new WorkoutAnswerInput(q.QuestionId, q.First)),
        .. answers ?? [],
    ];

    /// <summary>
    /// Right or wrong for each question of the set that reviews a recorded mistake, from the key. A question left without an answer is
    /// wrong: leaving out a hard question must not keep a mistake's run of right answers going. Answers to questions the set does not hold
    /// are ignored.
    /// </summary>
    internal static List<(string MistakeId, bool IsCorrect)> Grade(WorkoutAnswerKey key, IReadOnlyList<WorkoutAnswerInput>? answers)
    {
        var chosen = (answers ?? [])
            .Where(a => !string.IsNullOrWhiteSpace(a.QuestionId))
            .GroupBy(a => a.QuestionId.Trim(), StringComparer.OrdinalIgnoreCase)
            .ToDictionary(g => g.Key, g => g.First().OptionId?.Trim(), StringComparer.OrdinalIgnoreCase);

        return key.Questions
            .Where(q => !string.IsNullOrWhiteSpace(q.MistakeId))
            .Select(q => (q.MistakeId!, WorkoutAnswers.IsRight(q, chosen.GetValueOrDefault(q.QuestionId))))
            .ToList();
    }
}
