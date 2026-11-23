using Helix.Application.Features.AiFeedback.DTOs;
using MediatR;

namespace Helix.Application.Features.AiFeedback.Queries.GetFeedbackVersionHistory;

public record GetFeedbackVersionHistoryQuery(
    long AssignmentId,
    string QuestionId,
    int? PageNumber = null,
    int? PageSize = null)
    : IRequest<IReadOnlyList<FeedbackVersionDto>>;

