using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiFeedback.DTOs;
using Helix.Application.Features.AiFeedback.Helpers;
using Helix.Application.Features.Assignments;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.AiFeedback.Commands.ReEvaluateSubmissionAiFeedback;

public class ReEvaluateSubmissionAiFeedbackCommandHandler
    : IRequestHandler<ReEvaluateSubmissionAiFeedbackCommand, SubmissionAiFeedbackDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IDateTimeService _clock;
    private readonly ISubmissionAiFeedbackNotifier? _notifier;

    public ReEvaluateSubmissionAiFeedbackCommandHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser,
        IDateTimeService clock,
        ISubmissionAiFeedbackNotifier? notifier = null)
    {
        _context = context;
        _currentUser = currentUser;
        _clock = clock;
        _notifier = notifier;
    }

    public async Task<SubmissionAiFeedbackDto> Handle(
        ReEvaluateSubmissionAiFeedbackCommand request,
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
            throw new ConflictException("Bài nộp đã được rút lại.");
        }

        var feedback = submission.AiFeedback
            ?? throw new NotFoundException(nameof(SubmissionAiFeedback), request.SubmissionId);

        if (feedback.ReviewStatus == AiFeedbackReviewStatus.Approved)
        {
            throw new ConflictException("Nhận xét AI đã được chia sẻ cho học viên nên không thể đánh giá lại.");
        }

        if (feedback.GenerationStatus is not (AiFeedbackGenerationStatus.Generated or AiFeedbackGenerationStatus.Failed))
        {
            throw new ConflictException("AI đang đánh giá bài nộp này. Vui lòng đợi hoàn tất rồi thử lại.");
        }

        var language = AiFeedbackLanguages.Normalize(request.Language);
        var now = new DateTimeOffset(DateTime.SpecifyKind(_clock.UtcNow, DateTimeKind.Utc));

        // Back to the start of the pipeline: the background worker claims a pending row with no
        // attempts and no retry delay on its next poll and evaluates it in the requested language.
        feedback.Language = language;
        feedback.GenerationStatus = AiFeedbackGenerationStatus.Pending;
        feedback.PerQuestionJson = null;
        feedback.OverallFeedback = null;
        feedback.SuggestedScore = null;
        feedback.FailureReason = null;
        feedback.GeneratedAt = null;
        feedback.AttemptCount = 0;
        feedback.NextAttemptAt = null;
        feedback.ClaimedAt = null;
        feedback.ClaimedBy = null;
        feedback.UpdatedAt = now;

        try
        {
            await _context.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException ex)
        {
            throw new ConflictException("Nhận xét AI vừa thay đổi. Vui lòng tải lại trang.", ex);
        }

        _notifier?.Notify();

        return new SubmissionAiFeedbackDto(
            SubmissionId: submission.Id,
            GenerationStatus: feedback.GenerationStatus,
            SuggestedScore: feedback.SuggestedScore,
            OverallFeedback: feedback.OverallFeedback,
            PerQuestionJson: EssayFeedbackJson.Normalize(feedback.PerQuestionJson),
            AiModel: feedback.AiModel,
            FailureReason: feedback.FailureReason,
            GeneratedAt: feedback.GeneratedAt,
            IsAiProvisional: submission.Status != SubmissionStatus.Returned,
            ReviewStatus: feedback.ReviewStatus,
            ReviewedAt: feedback.ReviewedAt,
            ReleasedOverallFeedback: feedback.ReleasedOverallFeedback,
            ReleasedPerQuestionJson: feedback.ReleasedPerQuestionJson,
            UpdatedAt: feedback.UpdatedAt,
            Language: feedback.Language);
    }
}
