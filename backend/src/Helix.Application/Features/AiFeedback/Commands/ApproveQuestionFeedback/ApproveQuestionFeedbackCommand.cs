using Helix.Application.Features.AiFeedback.DTOs;
using MediatR;

namespace Helix.Application.Features.AiFeedback.Commands.ApproveQuestionFeedback;

public record ApproveQuestionFeedbackCommand(
    long AssignmentId,
    string QuestionId
) : IRequest<FeedbackItemDto>;

