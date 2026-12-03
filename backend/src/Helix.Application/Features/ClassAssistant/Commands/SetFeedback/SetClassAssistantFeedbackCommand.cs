using Helix.Application.Features.ClassAssistant.DTOs;
using MediatR;

namespace Helix.Application.Features.ClassAssistant.Commands.SetFeedback;

/// <summary>Thumbs up (1), thumbs down (-1) or clear the vote (null) on one assistant answer.</summary>
public sealed record SetClassAssistantFeedbackCommand(long MessageId, short? Rating) : IRequest<ClassAssistantFeedbackResultDto>;
