using Helix.Application.Features.AiFeedback.DTOs;
using MediatR;

namespace Helix.Application.Features.AiFeedback.Commands.RegenerateQuestionFeedback;

public record RegenerateQuestionFeedbackCommand(
    long AssignmentId,
    string QuestionId,
    bool Force = false
) : IRequest<FeedbackItemDto>;
