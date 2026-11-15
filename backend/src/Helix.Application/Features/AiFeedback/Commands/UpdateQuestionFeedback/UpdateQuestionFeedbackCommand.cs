using Helix.Application.Features.AiFeedback.DTOs;
using MediatR;

namespace Helix.Application.Features.AiFeedback.Commands.UpdateQuestionFeedback;

public record UpdateQuestionFeedbackCommand(
    long AssignmentId,
    string QuestionId,
    string ContentJson
) : IRequest<FeedbackItemDto>;

