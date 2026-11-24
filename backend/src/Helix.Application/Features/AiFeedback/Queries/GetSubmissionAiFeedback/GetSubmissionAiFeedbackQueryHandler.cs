using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiFeedback.DTOs;
using Helix.Application.Features.AiFeedback.Helpers;
using Helix.Application.Features.Submissions;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.AiFeedback.Queries.GetSubmissionAiFeedback;

public class GetSubmissionAiFeedbackQueryHandler
    : IRequestHandler<GetSubmissionAiFeedbackQuery, SubmissionAiFeedbackDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;

    public GetSubmissionAiFeedbackQueryHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser)
    {
        _context = context;
        _currentUser = currentUser;
    }

    public async Task<SubmissionAiFeedbackDto> Handle(
        GetSubmissionAiFeedbackQuery request,
        CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);

        var submission = await _context.Submissions.AsNoTracking()
            .Where(s => s.Id == request.SubmissionId)
            .Select(s => new
            {
                s.Id,
                s.StudentId,
                s.Status,
                MentorId = (long?)s.Assignment.Class.MentorId,
                s.Assignment.ShowScoreImmediately,
                s.Assignment.ShowFeedbackImmediately,
                AiFeedback = s.AiFeedback,
                ReviewerName = s.AiFeedback != null && s.AiFeedback.Reviewer != null
                    ? s.AiFeedback.Reviewer.FullName
                    : null,
                CurrentGrade = s.Grades.Where(g => g.IsCurrent).Select(g => (decimal?)g.Score).SingleOrDefault()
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
            throw new ForbiddenAccessException("You are not authorized to view this AI feedback.");
        }

        var feedback = submission.AiFeedback
            ?? throw new NotFoundException(nameof(SubmissionAiFeedback), request.SubmissionId);

        var visibility = SubmissionFeedbackVisibility.For(
            isAssignedMentor || isAdmin,
            submission.Status,
            submission.ShowScoreImmediately,
            submission.ShowFeedbackImmediately);
        var isProvisional = submission.Status != SubmissionStatus.Returned;

        if (visibility.IsPrivileged)
        {
            return new SubmissionAiFeedbackDto(
                SubmissionId: submission.Id,
                GenerationStatus: feedback.GenerationStatus,
                SuggestedScore: feedback.SuggestedScore,
                OverallFeedback: feedback.OverallFeedback,
                PerQuestionJson: EssayFeedbackJson.Normalize(feedback.PerQuestionJson),
                AiModel: feedback.AiModel,
                FailureReason: feedback.FailureReason,
                GeneratedAt: feedback.GeneratedAt,
                IsAiProvisional: isProvisional,
                MentorGrade: submission.CurrentGrade,
                ReviewStatus: feedback.ReviewStatus,
                ReviewedAt: feedback.ReviewedAt,
                ReviewedByName: submission.ReviewerName,
                ReleasedOverallFeedback: feedback.ReleasedOverallFeedback,
                ReleasedPerQuestionJson: feedback.ReleasedPerQuestionJson,
                UpdatedAt: feedback.UpdatedAt,
                Language: feedback.Language);
        }

        // Student: never the raw AI output and never an AI score (BR-29 — the mentor's grade is
        // the only score). Only content a mentor approved, under the shared visibility rule.
        var released = visibility.StudentMaySeeAiEssayFeedback(feedback.ReviewStatus);
        return new SubmissionAiFeedbackDto(
            SubmissionId: submission.Id,
            GenerationStatus: feedback.GenerationStatus,
            SuggestedScore: null,
            OverallFeedback: released ? feedback.ReleasedOverallFeedback : null,
            PerQuestionJson: released ? feedback.ReleasedPerQuestionJson : null,
            AiModel: null,
            FailureReason: null,
            GeneratedAt: feedback.GeneratedAt,
            IsAiProvisional: isProvisional,
            MentorGrade: visibility.ScoreVisible ? submission.CurrentGrade : null,
            // "Approved" is only meaningful to a student together with the content it releases.
            ReviewStatus: released ? AiFeedbackReviewStatus.Approved : AiFeedbackReviewStatus.Pending,
            ReviewedAt: released ? feedback.ReviewedAt : null);
    }
}
