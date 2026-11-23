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

namespace Helix.Application.Features.AiFeedback.Commands.UpdateQuestionFeedback;

public class UpdateQuestionFeedbackCommandHandler
    : IRequestHandler<UpdateQuestionFeedbackCommand, FeedbackItemDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;

    public UpdateQuestionFeedbackCommandHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser)
    {
        _context = context;
        _currentUser = currentUser;
    }

    public async Task<FeedbackItemDto> Handle(
        UpdateQuestionFeedbackCommand request,
        CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);
        var assignment = await ExerciseAccess.MentorAsync(_context, _currentUser, request.AssignmentId, false, cancellationToken);

        if (assignment.Exercise == null || string.IsNullOrWhiteSpace(assignment.Exercise.DraftJson))
        {
            throw new ConflictException("No exercise exists for this assignment.");
        }

        var draft = ExerciseJson.Draft(assignment.Exercise.DraftJson);
        var question = draft.Questions.FirstOrDefault(q => q.Id == request.QuestionId);
        if (question == null)
        {
            throw new NotFoundException("ExerciseQuestion", request.QuestionId);
        }

        var questionHash = Helpers.QuestionHasher.ComputeHash(question);

        var feedback = await _context.ExerciseQuestionFeedbacks
            .Include(f => f.Approver)
            .SingleOrDefaultAsync(
                f => f.AssignmentId == request.AssignmentId && f.QuestionId == request.QuestionId,
                cancellationToken);

        if (feedback == null)
        {
            feedback = new ExerciseQuestionFeedback
            {
                AssignmentId = request.AssignmentId,
                QuestionId = request.QuestionId,
                Status = QuestionFeedbackStatus.Pending,
                Source = "mentor",
                GenerationAttempt = 0,
                CreatedAt = DateTimeOffset.UtcNow,
                UpdatedAt = DateTimeOffset.UtcNow
            };
            _context.ExerciseQuestionFeedbacks.Add(feedback);
        }

        feedback.QuestionHash = questionHash;
        feedback.MentorContentJson = request.ContentJson;
        feedback.Source = "mentor";
        feedback.Status = QuestionFeedbackStatus.Pending;
        feedback.ApprovedBy = null;
        feedback.ApprovedAt = null;
        feedback.RejectionReason = null;

        var maxVersion = feedback.Id > 0
            ? await _context.ExerciseQuestionFeedbackVersions
                .Where(v => v.FeedbackId == feedback.Id)
                .MaxAsync(v => (short?)v.VersionNumber, cancellationToken) ?? 0
            : (short)0;
        var nextVersion = (short)(maxVersion + 1);
        var version = new ExerciseQuestionFeedbackVersion
        {
            FeedbackId = feedback.Id,
            VersionNumber = nextVersion,
            ContentJson = request.ContentJson,
            StatusSnapshot = feedback.Status.ToString().ToLowerInvariant(),
            SourceSnapshot = "mentor",
            ChangedBy = actor.Id,
            ChangeType = FeedbackChangeType.MentorEdited,
            ChangeNote = "Mentor edited content",
            CreatedAt = DateTimeOffset.UtcNow
        };

        if (feedback.Id == 0)
        {
            feedback.Versions.Add(version);
        }
        else
        {
            _context.ExerciseQuestionFeedbackVersions.Add(version);
        }

        var isNewFeedback = feedback.Id == 0;
        try
        {
            await ExerciseAccess.SaveAsync(_context, cancellationToken);
        }
        catch (DbUpdateException ex) when (isNewFeedback && ex is not DbUpdateConcurrencyException)
        {
            // Two first edits of the same question raced: the unique (assignment, question)
            // index rejected the second insert. Same answer as any other concurrent edit.
            throw new ConflictException("The feedback changed. Refresh and try again.", ex);
        }

        return new FeedbackItemDto(
            QuestionId: feedback.QuestionId,
            Status: feedback.Status,
            Source: feedback.Source,
            ActiveContentJson: feedback.MentorContentJson ?? feedback.AiContentJson,
            AiModel: feedback.AiModel,
            GenerationAttempt: feedback.GenerationAttempt,
            ApprovedBy: feedback.ApprovedBy,
            ApprovedByName: feedback.Approver?.FullName,
            ApprovedAt: feedback.ApprovedAt,
            RejectionReason: feedback.RejectionReason,
            VersionCount: nextVersion,
            CreatedAt: feedback.CreatedAt,
            UpdatedAt: feedback.UpdatedAt
        );
    }
}

