using System.Text.Json;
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

namespace Helix.Application.Features.AiFeedback.Commands.ApproveQuestionFeedback;

public class ApproveQuestionFeedbackCommandHandler
    : IRequestHandler<ApproveQuestionFeedbackCommand, FeedbackItemDto>
{
    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNameCaseInsensitive = true
    };

    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;

    public ApproveQuestionFeedbackCommandHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser)
    {
        _context = context;
        _currentUser = currentUser;
    }

    public async Task<FeedbackItemDto> Handle(
        ApproveQuestionFeedbackCommand request,
        CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);
        var assignment = await ExerciseAccess.MentorAsync(_context, _currentUser, request.AssignmentId, false, cancellationToken);

        var feedback = await _context.ExerciseQuestionFeedbacks
            .Include(f => f.Approver)
            .SingleOrDefaultAsync(
                f => f.AssignmentId == request.AssignmentId && f.QuestionId == request.QuestionId,
                cancellationToken);

        if (feedback == null)
        {
            throw new NotFoundException(nameof(ExerciseQuestionFeedback), $"{request.AssignmentId}/{request.QuestionId}");
        }

        if (assignment.Exercise == null)
        {
            throw new ConflictException("No exercise exists for this assignment.");
        }

        if (feedback.Status == QuestionFeedbackStatus.Rejected)
        {
            throw new ConflictException("Cannot approve a rejected feedback directly. Please edit or regenerate the feedback first.");
        }

        var draft = ExerciseJson.Draft(assignment.Exercise.DraftJson);
        var question = draft.Questions.FirstOrDefault(q => q.Id == request.QuestionId);
        if (question == null)
        {
            throw new ConflictException("The question was removed from the exercise. Cannot approve orphan feedback.");
        }

        var currentHash = Helpers.QuestionHasher.ComputeHash(question);
        if (!string.Equals(feedback.QuestionHash, currentHash, StringComparison.Ordinal))
        {
            throw new ConflictException("The question content has changed since feedback was generated. Please review or regenerate feedback before approving.");
        }

        var activeContent = feedback.MentorContentJson ?? feedback.AiContentJson ?? string.Empty;
        if (string.IsNullOrWhiteSpace(activeContent))
        {
            throw new ConflictException("Cannot approve feedback with empty content. Generate or edit feedback first.");
        }

        QuestionExplanationDto? explanationDto = null;
        try
        {
            explanationDto = JsonSerializer.Deserialize<QuestionExplanationDto>(activeContent, JsonOptions);
        }
        catch (JsonException)
        {
            // Invalid JSON
        }

        if (explanationDto == null || string.IsNullOrWhiteSpace(explanationDto.Explanation))
        {
            throw new ConflictException("Cannot approve feedback with invalid or missing explanation content. Please edit or regenerate the feedback first.");
        }

        feedback.Status = QuestionFeedbackStatus.Approved;
        feedback.ApprovedBy = actor.Id;
        feedback.ApprovedAt = DateTimeOffset.UtcNow;
        feedback.RejectionReason = null;

        var maxVersion = await _context.ExerciseQuestionFeedbackVersions
            .Where(v => v.FeedbackId == feedback.Id)
            .MaxAsync(v => (short?)v.VersionNumber, cancellationToken) ?? 0;
        var nextVersion = (short)(maxVersion + 1);
        var version = new ExerciseQuestionFeedbackVersion
        {
            FeedbackId = feedback.Id,
            VersionNumber = nextVersion,
            ContentJson = activeContent,
            StatusSnapshot = QuestionFeedbackStatus.Approved.ToString().ToLowerInvariant(),
            SourceSnapshot = feedback.Source,
            ChangedBy = actor.Id,
            ChangeType = FeedbackChangeType.Approved,
            ChangeNote = "Feedback approved by mentor",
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
            ApprovedBy: feedback.ApprovedBy,
            ApprovedByName: actor.FullName,
            ApprovedAt: feedback.ApprovedAt,
            RejectionReason: null,
            VersionCount: nextVersion,
            CreatedAt: feedback.CreatedAt,
            UpdatedAt: feedback.UpdatedAt
        );
    }
}

