using System.Text.Json;
using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiFeedback.DTOs;
using Helix.Application.Features.AiFeedback.Helpers;
using Helix.Application.Features.Assignments;
using Helix.Application.Features.Submissions;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.AiFeedback.Commands.ApproveSubmissionAiFeedback;

public class ApproveSubmissionAiFeedbackCommandHandler
    : IRequestHandler<ApproveSubmissionAiFeedbackCommand, SubmissionAiFeedbackReviewResult>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IDateTimeService _clock;
    private readonly IAppNotificationPublisher _publisher;

    public ApproveSubmissionAiFeedbackCommandHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser,
        IDateTimeService clock,
        IAppNotificationPublisher publisher)
    {
        _context = context;
        _currentUser = currentUser;
        _clock = clock;
        _publisher = publisher;
    }

    public async Task<SubmissionAiFeedbackReviewResult> Handle(
        ApproveSubmissionAiFeedbackCommand request,
        CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);

        var submission = await _context.Submissions
            .Include(s => s.Assignment).ThenInclude(a => a.Class)
            .Include(s => s.AiFeedback)
            .SingleOrDefaultAsync(s => s.Id == request.SubmissionId, cancellationToken)
            ?? throw new NotFoundException(nameof(Submission), request.SubmissionId);

        AssignmentAccess.RequireAssignedMentor(actor, submission.Assignment.Class.MentorId);

        if (submission.Status == SubmissionStatus.NotSubmitted)
        {
            throw new ConflictException("Submission has been withdrawn.");
        }

        var feedback = submission.AiFeedback
            ?? throw new NotFoundException(nameof(SubmissionAiFeedback), request.SubmissionId);

        if (feedback.GenerationStatus != AiFeedbackGenerationStatus.Generated)
        {
            throw new ConflictException("AI evaluation has not finished for this submission.");
        }

        if (feedback.UpdatedAt != request.ExpectedUpdatedAt)
        {
            throw new ConflictException("The AI feedback changed. Refresh before approving.");
        }

        List<EssayQuestionResultDto> aiResults;
        try
        {
            aiResults = EssayFeedbackJson.Read(feedback.PerQuestionJson);
        }
        catch (JsonException ex)
        {
            throw new ConflictException("Stored AI essay feedback is malformed and cannot be released.", ex);
        }

        var aiById = aiResults
            .GroupBy(r => r.QuestionId, StringComparer.Ordinal)
            .ToDictionary(g => g.Key, g => g.Last(), StringComparer.Ordinal);

        var unknown = request.Questions
            .Select(q => q.QuestionId)
            .Where(id => !aiById.ContainsKey(id))
            .ToList();
        if (unknown.Count > 0)
        {
            throw new ValidationException("Questions", $"Unknown essay question IDs: {string.Join(", ", unknown)}");
        }

        // AI points are deliberately dropped: the released copy carries text only.
        var released = request.Questions
            .Select(q => new EssayQuestionResultDto(
                QuestionId: q.QuestionId,
                SuggestedPoints: null,
                MaxPoints: aiById[q.QuestionId].MaxPoints,
                EvaluationSummary: q.EvaluationSummary.Trim(),
                GrammarIssues: Clean(q.GrammarIssues),
                VocabularyNotes: Clean(q.VocabularyNotes),
                Strengths: Clean(q.Strengths),
                Improvements: Clean(q.Improvements),
                ContentAnalysis: string.IsNullOrWhiteSpace(q.ContentAnalysis) ? null : q.ContentAnalysis.Trim()))
            .ToList();

        var now = new DateTimeOffset(DateTime.SpecifyKind(_clock.UtcNow, DateTimeKind.Utc));
        var isFirstRelease = feedback.ReviewStatus != AiFeedbackReviewStatus.Approved;
        feedback.ReleasedOverallFeedback = string.IsNullOrWhiteSpace(request.OverallFeedback)
            ? null
            : request.OverallFeedback.Trim();
        feedback.ReleasedPerQuestionJson = released.Count > 0 ? EssayFeedbackJson.Write(released) : null;
        feedback.ReviewStatus = AiFeedbackReviewStatus.Approved;
        feedback.ReviewedBy = actor.Id;
        feedback.ReviewedAt = now;

        // Tell the student once, and only when the feedback is visible to them now. While the score is
        // still hidden the student would open an empty page; the GradeReturned notification sent when the
        // grade is returned covers that case. Re-editing an approved release does not notify again.
        var visibleToStudent = SubmissionFeedbackVisibility.For(
                isPrivileged: false,
                submission.Status,
                submission.Assignment.ShowScoreImmediately,
                submission.Assignment.ShowFeedbackImmediately)
            .StudentMaySeeAiEssayFeedback(AiFeedbackReviewStatus.Approved);
        if (request.NotifyStudent && isFirstRelease && visibleToStudent)
        {
            // Saved with the approval below, pushed only after it commits.
            _publisher.Enqueue(
                submission.StudentId,
                NotificationType.GradeReturned,
                "Giáo viên đã chia sẻ nhận xét bài làm",
                submission.Assignment.Title,
                $"/student/assignments/{submission.AssignmentId}");
        }

        try
        {
            await _context.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException ex)
        {
            throw new ConflictException("The AI feedback changed. Refresh before approving.", ex);
        }

        await _publisher.DispatchQueuedRealtimeAsync(cancellationToken);

        return new SubmissionAiFeedbackReviewResult(submission.Id, feedback.ReviewStatus, now, feedback.UpdatedAt);
    }

    private static IReadOnlyList<string> Clean(IReadOnlyList<string>? items) =>
        items is null
            ? []
            : items.Where(i => !string.IsNullOrWhiteSpace(i)).Select(i => i.Trim()).ToList();
}
