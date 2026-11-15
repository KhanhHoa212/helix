using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiFeedback.DTOs;
using Helix.Application.Features.Exercises;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.AiFeedback.Queries.GetExerciseFeedbackStatus;

public class GetExerciseFeedbackStatusQueryHandler
    : IRequestHandler<GetExerciseFeedbackStatusQuery, ExerciseFeedbackSummaryDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;

    public GetExerciseFeedbackStatusQueryHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser)
    {
        _context = context;
        _currentUser = currentUser;
    }

    public async Task<ExerciseFeedbackSummaryDto> Handle(
        GetExerciseFeedbackStatusQuery request,
        CancellationToken cancellationToken)
    {
        await ExerciseAccess.MentorAsync(_context, _currentUser, request.AssignmentId, true, cancellationToken);

        var items = await _context.ExerciseQuestionFeedbacks
            .AsNoTracking()
            .Where(f => f.AssignmentId == request.AssignmentId)
            .OrderBy(f => f.QuestionId)
            .Select(f => new FeedbackItemDto(
                f.QuestionId,
                f.Status,
                f.Source,
                f.MentorContentJson ?? f.AiContentJson,
                f.AiModel,
                f.GenerationAttempt,
                f.ApprovedBy,
                f.Approver != null ? f.Approver.FullName : null,
                f.ApprovedAt,
                f.RejectionReason,
                f.Versions.Count,
                f.CreatedAt,
                f.UpdatedAt
            ))
            .ToListAsync(cancellationToken);

        var countSummary = new FeedbackCountSummaryDto(
            Total: items.Count,
            Approved: items.Count(f => f.Status == QuestionFeedbackStatus.Approved),
            Pending: items.Count(f => f.Status == QuestionFeedbackStatus.Pending),
            Rejected: items.Count(f => f.Status == QuestionFeedbackStatus.Rejected),
            NeedsReview: items.Count(f => f.Status == QuestionFeedbackStatus.NeedsReview)
        );

        return new ExerciseFeedbackSummaryDto(
            AssignmentId: request.AssignmentId,
            Summary: countSummary,
            Items: items
        );
    }
}
