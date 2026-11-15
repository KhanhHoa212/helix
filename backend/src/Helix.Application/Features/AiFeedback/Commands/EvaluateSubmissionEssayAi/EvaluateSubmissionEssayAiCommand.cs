using MediatR;

namespace Helix.Application.Features.AiFeedback.Commands.EvaluateSubmissionEssayAi;

/// <summary>
/// Background command to evaluate essay responses in an interactive exercise submission using Gemini AI.
/// </summary>
public record EvaluateSubmissionEssayAiCommand(long SubmissionId, string? WorkerId = null) : IRequest<bool>;

