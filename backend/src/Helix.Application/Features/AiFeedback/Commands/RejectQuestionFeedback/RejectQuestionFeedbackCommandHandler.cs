using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiFeedback.DTOs;
using Helix.Application.Features.Exercises;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.AiFeedback.Commands.RejectQuestionFeedback;

public class RejectQuestionFeedbackCommandHandler
    : IRequestHandler<RejectQuestionFeedbackCommand, FeedbackItemDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;

    public RejectQuestionFeedbackCommandHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser)
    {
        _context = context;
        _currentUser = currentUser;
    }

    public async Task<FeedbackItemDto> Handle(
        RejectQuestionFeedbackCommand request,
        CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);
        await ExerciseAccess.MentorAsync(_context, _currentUser, request.AssignmentId, false, cancellationToken);

        var feedback = await _context.ExerciseQuestionFeedbacks
            .Include(f => f.Approver)
            .SingleOrDefaultAsync(
                f => f.AssignmentId == request.AssignmentId && f.QuestionId == request.QuestionId,
                cancellationToken);

        if (feedback == null)
        {
            throw new NotFoundException(nameof(ExerciseQuestionFeedback), $"{request.AssignmentId}/{request.QuestionId}");
        }

        feedback.Status = QuestionFeedbackStatus.Rejected;
        feedback.RejectionReason = request.Reason;
        feedback.ApprovedBy = null;
        feedback.ApprovedAt = null;

        var maxVersion = await _context.ExerciseQuestionFeedbackVersions
            .Where(v => v.FeedbackId == feedback.Id)
            .MaxAsync(v => (short?)v.VersionNumber, cancellationToken) ?? 0;
        var nextVersion = (short)(maxVersion + 1);
        var activeContent = feedback.MentorContentJson ?? feedback.AiContentJson ?? string.Empty;
        var version = new ExerciseQuestionFeedbackVersion
        {
            FeedbackId = feedback.Id,
            VersionNumber = nextVersion,
            ContentJson = activeContent,
            StatusSnapshot = QuestionFeedbackStatus.Rejected.ToString().ToLowerInvariant(),
            SourceSnapshot = feedback.Source,
            ChangedBy = actor.Id,
            ChangeType = FeedbackChangeType.Rejected,
            ChangeNote = request.Reason,
            CreatedAt = DateTimeOffset.UtcNow
        };

        _context.ExerciseQuestionFeedbackVersions.Add(version);
        await ExerciseAccess.SaveAsync(_context, cancellationToken);

        return new FeedbackItemDto(
            QuestionId: feedback.QuestionId,
            Status: feedback.Status,
            Source: feedback.Source,
            ActiveContentJson: activeContent,
            AiModel: feedback.AiModel,
            GenerationAttempt: feedback.GenerationAttempt,
            ApprovedBy: null,
            ApprovedByName: null,
            ApprovedAt: null,
            RejectionReason: feedback.RejectionReason,
            VersionCount: nextVersion,
            CreatedAt: feedback.CreatedAt,
            UpdatedAt: feedback.UpdatedAt
        );
    }
}

