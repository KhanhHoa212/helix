using Helix.Application.Features.AiFeedback.DTOs;
using MediatR;

namespace Helix.Application.Features.AiFeedback.Commands.RejectQuestionFeedback;

public record RejectQuestionFeedbackCommand(
    long AssignmentId,
    string QuestionId,
    string Reason
) : IRequest<FeedbackItemDto>;

