using System.Text.Json;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiFeedback;
using Helix.Application.Features.AiFeedback.DTOs;
using Helix.Application.Features.AiFeedback.Helpers;
using Helix.Application.Features.Exercises;
using Helix.Application.Features.Exercises.DTOs;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace Helix.Application.Features.AiFeedback.Commands.EvaluateSubmissionEssayAi;

public class EvaluateSubmissionEssayAiCommandHandler
    : IRequestHandler<EvaluateSubmissionEssayAiCommand, bool>
{
    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNameCaseInsensitive = true
    };

    private readonly IApplicationDbContext _context;
    private readonly IAiFeedbackService _aiService;
    private readonly ILogger<EvaluateSubmissionEssayAiCommandHandler> _logger;

    public EvaluateSubmissionEssayAiCommandHandler(
        IApplicationDbContext context,
        IAiFeedbackService aiService,
        ILogger<EvaluateSubmissionEssayAiCommandHandler> logger)
    {
        _context = context;
        _aiService = aiService;
        _logger = logger;
    }

    public async Task<bool> Handle(
        EvaluateSubmissionEssayAiCommand request,
        CancellationToken cancellationToken)
    {
        var submission = await _context.Submissions
            .Include(s => s.Assignment)
                .ThenInclude(a => a.Exercise)
            .Include(s => s.Assignment)
                .ThenInclude(a => a.SkillArea)
            .Include(s => s.AiFeedback)
            .SingleOrDefaultAsync(s => s.Id == request.SubmissionId, cancellationToken);

        if (submission == null || submission.AiFeedback == null)
        {
            _logger.LogWarning("Submission {SubmissionId} or its AiFeedback record was not found.", request.SubmissionId);
            return false;
        }

        if (submission.AiFeedback.GenerationStatus is not (AiFeedbackGenerationStatus.Processing or AiFeedbackGenerationStatus.Pending))
        {
            return true;
        }

        // Fencing check: ensure only the worker currently holding the claim can process
        if (!string.IsNullOrEmpty(request.WorkerId) &&
            submission.AiFeedback.ClaimedBy != null &&
            !string.Equals(submission.AiFeedback.ClaimedBy, request.WorkerId, StringComparison.Ordinal))
        {
            _logger.LogWarning(
                "Worker {WorkerId} cannot process submission {SubmissionId}: active claim belongs to {CurrentClaimant}.",
                request.WorkerId, request.SubmissionId, submission.AiFeedback.ClaimedBy);
            return false;
        }

        if (submission.Assignment.Exercise == null ||
            string.IsNullOrWhiteSpace(submission.Assignment.Exercise.DraftJson) ||
            string.IsNullOrWhiteSpace(submission.ExerciseAnswersJson))
        {
            submission.AiFeedback.GenerationStatus = AiFeedbackGenerationStatus.Failed;
            submission.AiFeedback.FailureReason = "Submission does not contain interactive exercise data.";
            submission.AiFeedback.ClaimedAt = null;
            submission.AiFeedback.ClaimedBy = null;
            submission.AiFeedback.NextAttemptAt = null;
            submission.AiFeedback.UpdatedAt = DateTimeOffset.UtcNow;
            await _context.SaveChangesAsync(cancellationToken);
            return false;
        }

        ExerciseDraftDto draft;
        List<ExerciseAnswerDto> answers;
        Dictionary<string, string> answerMap;

        try
        {
            draft = ExerciseJson.Draft(submission.Assignment.Exercise.DraftJson);
            answers = ExerciseJson.Read<List<ExerciseAnswerDto>>(submission.ExerciseAnswersJson);
            answerMap = answers
                .GroupBy(a => a.QuestionId)
                .ToDictionary(g => g.Key, g => g.Last().Value, StringComparer.Ordinal);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Failed to parse exercise data for submission {SubmissionId}", submission.Id);
            submission.AiFeedback.GenerationStatus = AiFeedbackGenerationStatus.Failed;
            submission.AiFeedback.FailureReason = "Submission data is malformed or invalid.";
            submission.AiFeedback.ClaimedAt = null;
            submission.AiFeedback.ClaimedBy = null;
            submission.AiFeedback.NextAttemptAt = null;
            submission.AiFeedback.UpdatedAt = DateTimeOffset.UtcNow;
            await _context.SaveChangesAsync(CancellationToken.None);
            return false;
        }

        var essayQuestions = draft.Questions.Where(q => q.Kind is "Essay").ToList();
        if (essayQuestions.Count == 0)
        {
            submission.AiFeedback.GenerationStatus = AiFeedbackGenerationStatus.Generated;
            submission.AiFeedback.GeneratedAt = DateTimeOffset.UtcNow;
            submission.AiFeedback.ClaimedAt = null;
            submission.AiFeedback.ClaimedBy = null;
            submission.AiFeedback.NextAttemptAt = null;
            submission.AiFeedback.FailureReason = null;
            submission.AiFeedback.UpdatedAt = DateTimeOffset.UtcNow;
            await _context.SaveChangesAsync(cancellationToken);
            return true;
        }

        var questionIds = essayQuestions.Select(q => q.Id).ToList();
        var approvedFeedbacks = await _context.ExerciseQuestionFeedbacks
            .AsNoTracking()
            .Where(f => f.AssignmentId == submission.AssignmentId &&
                        questionIds.Contains(f.QuestionId) &&
                        f.Status == QuestionFeedbackStatus.Approved)
            .ToListAsync(cancellationToken);

        var feedbackMap = approvedFeedbacks.ToDictionary(f => f.QuestionId, StringComparer.Ordinal);
        var skillAreaName = submission.Assignment.SkillArea?.Name ?? "English";
        var language = AiFeedbackLanguages.Normalize(submission.AiFeedback.Language ?? draft.AiFeedbackLanguage);

        var essayResults = new List<EssayQuestionResultDto>();
        if (!string.IsNullOrWhiteSpace(submission.AiFeedback.PerQuestionJson))
        {
            try
            {
                essayResults = EssayFeedbackJson.Read(submission.AiFeedback.PerQuestionJson);
            }
            catch (JsonException ex)
            {
                _logger.LogError(ex, "Stored essay feedback is malformed for submission {SubmissionId}", submission.Id);
                submission.AiFeedback.GenerationStatus = AiFeedbackGenerationStatus.Failed;
                submission.AiFeedback.FailureReason = "Stored AI essay feedback is malformed.";
                submission.AiFeedback.ClaimedAt = null;
                submission.AiFeedback.ClaimedBy = null;
                submission.AiFeedback.NextAttemptAt = null;
                submission.AiFeedback.UpdatedAt = DateTimeOffset.UtcNow;
                await _context.SaveChangesAsync(CancellationToken.None);
                return false;
            }
        }

        var completedQuestionIds = essayResults.Select(result => result.QuestionId).ToHashSet(StringComparer.Ordinal);
        var questionsToEvaluate = essayQuestions.Where(question => !completedQuestionIds.Contains(question.Id)).ToList();

        foreach (var q in questionsToEvaluate)
        {
            if (!string.IsNullOrEmpty(request.WorkerId))
            {
                var heartbeat = await _context.HeartbeatSubmissionAiFeedbackClaimAsync(
                    submission.AiFeedback.Id, request.WorkerId, DateTimeOffset.UtcNow, cancellationToken);
                if (heartbeat == 0)
                {
                    _logger.LogWarning(
                        "Worker {WorkerId} lost claim for SubmissionAiFeedback {FeedbackId}. Aborting essay evaluation.",
                        request.WorkerId, submission.AiFeedback.Id);
                    return false;
                }
            }

            var studentAnswer = answerMap.GetValueOrDefault(q.Id, string.Empty);
            string? scoringGuide = null;
            IReadOnlyList<string>? keyExpectedPoints = null;

            if (feedbackMap.TryGetValue(q.Id, out var fb) &&
                !string.IsNullOrWhiteSpace(fb.MentorContentJson ?? fb.AiContentJson))
            {
                try
                {
                    var content = JsonSerializer.Deserialize<QuestionExplanationDto>(
                        fb.MentorContentJson ?? fb.AiContentJson!, JsonOptions);
                    scoringGuide = content?.ScoringGuide;
                    keyExpectedPoints = content?.KeyExpectedPoints;
                }
                catch (Exception ex)
                {
                    _logger.LogWarning(ex, "Failed to parse question explanation JSON for question {QuestionId}", q.Id);
                }
            }

            try
            {
                var result = await _aiService.AnalyzeEssaySubmissionAsync(
                    q.Prompt,
                    q.Context,
                    studentAnswer,
                    q.Points,
                    skillAreaName,
                    scoringGuide,
                    keyExpectedPoints,
                    language,
                    cancellationToken);

                var locatedErrors = EssayErrorLocator.Locate(studentAnswer, result.Errors);

                essayResults.Add(new EssayQuestionResultDto(
                    QuestionId: q.Id,
                    SuggestedPoints: result.SuggestedPoints,
                    MaxPoints: q.Points,
                    EvaluationSummary: result.EvaluationSummary,
                    GrammarIssues: result.GrammarIssues,
                    VocabularyNotes: result.VocabularyNotes,
                    Strengths: result.Strengths,
                    Improvements: result.Improvements,
                    ContentAnalysis: result.ContentAnalysis,
                    Errors: locatedErrors,
                    Criteria: result.Criteria));
            }
            catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
            {
                // Host shutdown must not consume a retry attempt or mark the submission failed.
                _logger.LogInformation("Essay analysis cancelled due to host cancellation for submission {SubmissionId}", submission.Id);
                if (!string.IsNullOrEmpty(request.WorkerId))
                {
                    var released = await _context.ReleaseSubmissionAiFeedbackClaimAsync(
                        submission.AiFeedback.Id,
                        request.WorkerId,
                        DateTimeOffset.UtcNow,
                        CancellationToken.None);
                    if (released == 0)
                    {
                        _logger.LogInformation(
                            "Worker {WorkerId} no longer owns the claim for submission {SubmissionId}; leaving the active claim unchanged.",
                            request.WorkerId, submission.Id);
                    }
                }
                return false;
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "AI essay analysis failed for question {QuestionId} on submission {SubmissionId}", q.Id, submission.Id);
            }
        }

        // Final fencing is enforced by the database, not by the copy loaded at the start: a lease
        // reclaim moves updated_at (the concurrency token), so a worker that lost its claim during
        // the last AI call fails in PersistResultAsync instead of overwriting the new owner.

        var autoEvaluation = ExerciseRules.Evaluate(draft.Questions, answers);
        var totalEssayScore = essayResults.Sum(result => result.SuggestedPoints ?? 0m);
        var totalSuggestedScore = autoEvaluation.EarnedPoints + totalEssayScore;
        var completedCount = essayResults.Select(result => result.QuestionId).Distinct(StringComparer.Ordinal).Count();
        var unresolvedQuestionIds = essayQuestions
            .Select(question => question.Id)
            .Where(questionId => !essayResults.Any(result => result.QuestionId == questionId))
            .ToList();
        var hasUnresolvedQuestions = unresolvedQuestionIds.Count > 0;

        submission.AiFeedback.Language = language;
        submission.AiFeedback.SuggestedScore = totalSuggestedScore;
        submission.AiFeedback.OverallFeedback = ComposeOverallFeedback(essayResults, draft.Questions);
        submission.AiFeedback.PerQuestionJson = EssayFeedbackJson.Write(essayResults);
        submission.AiFeedback.AiModel = _aiService.EffectiveFeedbackModel;
        submission.AiFeedback.FailureReason = hasUnresolvedQuestions
            ? $"{unresolvedQuestionIds.Count} of {essayQuestions.Count} essay question(s) could not be evaluated by AI: {string.Join(", ", unresolvedQuestionIds)}."
            : null;
        submission.AiFeedback.ClaimedAt = null;
        submission.AiFeedback.ClaimedBy = null;
        submission.AiFeedback.UpdatedAt = DateTimeOffset.UtcNow;
        submission.ExerciseSuggestedScore = totalSuggestedScore;

        if (hasUnresolvedQuestions && submission.AiFeedback.AttemptCount < SubmissionEssayEvaluationPolicy.MaxAttempts)
        {
            submission.AiFeedback.GenerationStatus = AiFeedbackGenerationStatus.Pending;
            submission.AiFeedback.NextAttemptAt = DateTimeOffset.UtcNow.Add(
                SubmissionEssayEvaluationPolicy.GetRetryDelay(submission.AiFeedback.AttemptCount));
            await PersistResultAsync(request.SubmissionId);
            return false;
        }

        submission.AiFeedback.NextAttemptAt = null;
        submission.AiFeedback.GenerationStatus = hasUnresolvedQuestions && completedCount == 0
            ? AiFeedbackGenerationStatus.Failed
            : AiFeedbackGenerationStatus.Generated;
        if (submission.AiFeedback.GenerationStatus == AiFeedbackGenerationStatus.Generated)
        {
            submission.AiFeedback.GeneratedAt = DateTimeOffset.UtcNow;
        }

        if (!await PersistResultAsync(request.SubmissionId))
        {
            return false;
        }

        return submission.AiFeedback.GenerationStatus != AiFeedbackGenerationStatus.Failed;
    }

    /// <summary>
    /// The summaries without internal question ids: one essay shows just its summary, several are
    /// labelled "Câu {n}" by their order in the exercise.
    /// </summary>
    internal static string ComposeOverallFeedback(
        IReadOnlyList<EssayQuestionResultDto> results,
        IReadOnlyList<ExerciseQuestionDto> questions)
    {
        var order = questions
            .Select((question, index) => (question.Id, Number: index + 1))
            .ToDictionary(item => item.Id, item => item.Number, StringComparer.Ordinal);

        var ordered = results
            .Where(result => !string.IsNullOrWhiteSpace(result.EvaluationSummary))
            .OrderBy(result => order.GetValueOrDefault(result.QuestionId, int.MaxValue))
            .ToList();

        if (ordered.Count == 1)
        {
            return ordered[0].EvaluationSummary.Trim();
        }

        return string.Join("\n\n", ordered.Select(result =>
            order.TryGetValue(result.QuestionId, out var number)
                ? $"Câu {number}: {result.EvaluationSummary.Trim()}"
                : result.EvaluationSummary.Trim()));
    }

    /// <summary>
    /// Saves the evaluation unless the row changed underneath it (lease reclaimed by another
    /// worker, or the student withdrew the submission). The other writer owns the final state.
    /// </summary>
    private async Task<bool> PersistResultAsync(long submissionId)
    {
        try
        {
            await _context.SaveChangesAsync(CancellationToken.None);
            return true;
        }
        catch (DbUpdateConcurrencyException)
        {
            _logger.LogWarning(
                "Discarding AI evaluation result for submission {SubmissionId}: the claim or submission changed concurrently.",
                submissionId);
            return false;
        }
    }
}

