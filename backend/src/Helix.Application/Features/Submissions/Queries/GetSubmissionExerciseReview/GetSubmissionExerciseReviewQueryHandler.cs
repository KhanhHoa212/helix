using System.Text.Json;
using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiFeedback.DTOs;
using Helix.Application.Features.AiFeedback.Helpers;
using Helix.Application.Features.Exercises;
using Helix.Application.Features.Exercises.DTOs;
using Helix.Application.Features.Submissions.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Submissions.Queries.GetSubmissionExerciseReview;

public class GetSubmissionExerciseReviewQueryHandler
    : IRequestHandler<GetSubmissionExerciseReviewQuery, SubmissionExerciseReviewDto>
{
    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNameCaseInsensitive = true
    };

    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;

    public GetSubmissionExerciseReviewQueryHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser)
    {
        _context = context;
        _currentUser = currentUser;
    }

    public async Task<SubmissionExerciseReviewDto> Handle(
        GetSubmissionExerciseReviewQuery request,
        CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);

        var submission = await _context.Submissions.AsNoTracking()
            .Where(s => s.Id == request.SubmissionId)
            .Select(s => new
            {
                s.Id,
                s.AssignmentId,
                s.StudentId,
                s.AttemptNumber,
                s.SubmittedAt,
                s.Status,
                s.ExerciseAnswersJson,
                MentorId = (long?)s.Assignment.Class.MentorId,
                s.Assignment.ShowScoreImmediately,
                s.Assignment.ShowFeedbackImmediately,
                ExerciseDraftJson = s.Assignment.Exercise == null ? null : s.Assignment.Exercise.DraftJson,
                CurrentGrade = s.Grades.Where(g => g.IsCurrent).Select(g => new { g.Score, g.Feedback }).FirstOrDefault()
            })
            .SingleOrDefaultAsync(cancellationToken);

        if (submission == null)
        {
            throw new NotFoundException(nameof(Submission), request.SubmissionId);
        }

        var isOwner = actor.Role == UserRole.Student && actor.Id == submission.StudentId;
        var isAssignedMentor = actor.Role == UserRole.Mentor && actor.Id == submission.MentorId;
        var isAdmin = actor.Role == UserRole.Admin;

        if (!isOwner && !isAssignedMentor && !isAdmin)
        {
            throw new ForbiddenAccessException("You are not authorized to view this exercise review.");
        }

        if (submission.Status == SubmissionStatus.NotSubmitted)
        {
            throw new ConflictException("Submission has been withdrawn.");
        }

        if (string.IsNullOrWhiteSpace(submission.ExerciseDraftJson) ||
            string.IsNullOrWhiteSpace(submission.ExerciseAnswersJson))
        {
            throw new ConflictException("This submission does not belong to an interactive exercise.");
        }

        var draft = ExerciseJson.Draft(submission.ExerciseDraftJson);
        var studentAnswers = ExerciseJson.Read<List<ExerciseAnswerDto>>(submission.ExerciseAnswersJson);
        var detailed = ExerciseRules.EvaluateDetailed(draft.Questions, studentAnswers);
        var answerMap = studentAnswers.ToDictionary(a => a.QuestionId, a => a.Value, StringComparer.Ordinal);
        var evalMap = detailed.QuestionEvaluations.ToDictionary(e => e.QuestionId, StringComparer.Ordinal);

        var isPrivileged = isAssignedMentor || isAdmin;
        var visibility = SubmissionFeedbackVisibility.For(
            isPrivileged, submission.Status, submission.ShowScoreImmediately, submission.ShowFeedbackImmediately);
        var scoreVisible = visibility.ScoreVisible;
        var feedbackVisible = visibility.FeedbackVisible;

        // A review is a walk through the questions, so it is only available once the score is. While the
        // score is hidden the student gets the visibility flags and nothing else: no questions, answers or
        // feedback, whatever the "show feedback immediately" setting says.
        if (!scoreVisible)
        {
            return new SubmissionExerciseReviewDto(
                SubmissionId: submission.Id,
                AssignmentId: submission.AssignmentId,
                AttemptNumber: submission.AttemptNumber,
                EarnedPoints: null,
                PossiblePoints: detailed.PossiblePoints,
                SubmittedAt: submission.SubmittedAt,
                RequiresManualGrading: detailed.RequiresManualGrading,
                Questions: [],
                ScoreVisible: false,
                FeedbackVisible: false,
                OfficialScore: null,
                SubmissionStatus: submission.Status.ToString(),
                MentorFeedback: null);
        }

        var feedbackMap = new Dictionary<string, Helix.Domain.Entities.ExerciseQuestionFeedback>(StringComparer.Ordinal);
        if (feedbackVisible)
        {
            var approvedFeedbacks = await _context.ExerciseQuestionFeedbacks.AsNoTracking()
                .Where(f => f.AssignmentId == submission.AssignmentId && f.Status == QuestionFeedbackStatus.Approved)
                .ToListAsync(cancellationToken);

            feedbackMap = approvedFeedbacks.ToDictionary(f => f.QuestionId, StringComparer.Ordinal);
        }

        var questionReviews = new List<SubmissionExerciseQuestionReviewDto>(draft.Questions.Count);
        foreach (var q in draft.Questions)
        {
            evalMap.TryGetValue(q.Id, out var qEval);
            var studentAnswer = answerMap.GetValueOrDefault(q.Id);
            var currentHash = QuestionHasher.ComputeHash(q);

            if (!scoreVisible)
            {
                questionReviews.Add(new SubmissionExerciseQuestionReviewDto(
                    QuestionId: q.Id,
                    Kind: q.Kind,
                    Prompt: q.Prompt,
                    Points: q.Points,
                    EarnedPoints: null,
                    IsCorrect: null,
                    StudentAnswer: studentAnswer,
                    Status: "PendingMentor",
                    Feedback: null));
                continue;
            }

            if (q.Kind is "Essay" or "FillBlank")
            {
                questionReviews.Add(new SubmissionExerciseQuestionReviewDto(
                    QuestionId: q.Id,
                    Kind: q.Kind,
                    Prompt: q.Prompt,
                    Points: q.Points,
                    EarnedPoints: 0m,
                    IsCorrect: null,
                    StudentAnswer: studentAnswer,
                    Status: "PendingMentor",
                    Feedback: null));
                continue;
            }

            var isCorrect = qEval?.IsCorrect == true;
            var earnedPoints = qEval?.EarnedPoints ?? 0m;
            StudentQuestionFeedbackDto? feedback = null;

            // Only incorrect questions receive approved feedback (Section E.3)
            if (feedbackVisible && !isCorrect && feedbackMap.TryGetValue(q.Id, out var fb) && fb.QuestionHash == currentHash)
            {
                var contentJson = fb.MentorContentJson ?? fb.AiContentJson;
                if (!string.IsNullOrWhiteSpace(contentJson))
                {
                    try
                    {
                        var expDto = JsonSerializer.Deserialize<QuestionExplanationDto>(contentJson, JsonOptions);
                        if (expDto != null)
                        {
                            string? selectedOptionExp = null;
                            if (q.Kind is "SingleChoice" or "TrueFalse" && !string.IsNullOrWhiteSpace(studentAnswer))
                            {
                                expDto.IncorrectOptionExplanations?.TryGetValue(studentAnswer, out selectedOptionExp);
                            }
                            else if (q.Kind == "MultipleChoice" && qEval?.SelectedWrongOptionIds is { Count: > 0 } wrongIds)
                            {
                                var optionExps = wrongIds
                                    .Where(id => expDto.IncorrectOptionExplanations != null && expDto.IncorrectOptionExplanations.ContainsKey(id))
                                    .Select(id => expDto.IncorrectOptionExplanations![id]);
                                selectedOptionExp = string.Join("; ", optionExps);
                            }

                            feedback = new StudentQuestionFeedbackDto(
                                Explanation: expDto.Explanation,
                                SelectedOptionExplanation: string.IsNullOrWhiteSpace(selectedOptionExp) ? null : selectedOptionExp,
                                CommonMisconceptions: expDto.CommonMisconceptions,
                                RelatedKnowledge: expDto.RelatedKnowledge,
                                Translation: string.IsNullOrWhiteSpace(expDto.Translation) ? null : expDto.Translation);
                        }
                    }
                    catch
                    {
                        // JSON deserialization failure falls back to null feedback gracefully
                    }
                }
            }

            questionReviews.Add(new SubmissionExerciseQuestionReviewDto(
                QuestionId: q.Id,
                Kind: q.Kind,
                Prompt: q.Prompt,
                Points: q.Points,
                EarnedPoints: earnedPoints,
                IsCorrect: isCorrect,
                StudentAnswer: studentAnswer,
                Status: "Evaluated",
                Feedback: feedback));
        }

        return new SubmissionExerciseReviewDto(
            SubmissionId: submission.Id,
            AssignmentId: submission.AssignmentId,
            AttemptNumber: submission.AttemptNumber,
            EarnedPoints: scoreVisible ? detailed.EarnedPoints : null,
            PossiblePoints: detailed.PossiblePoints,
            SubmittedAt: submission.SubmittedAt,
            RequiresManualGrading: detailed.RequiresManualGrading,
            Questions: questionReviews,
            ScoreVisible: scoreVisible,
            FeedbackVisible: feedbackVisible,
            OfficialScore: scoreVisible && (isPrivileged || submission.Status == SubmissionStatus.Returned) ? submission.CurrentGrade?.Score : null,
            SubmissionStatus: submission.Status.ToString(),
            MentorFeedback: feedbackVisible && (isPrivileged || submission.Status == SubmissionStatus.Returned) ? submission.CurrentGrade?.Feedback : null);
    }
}
