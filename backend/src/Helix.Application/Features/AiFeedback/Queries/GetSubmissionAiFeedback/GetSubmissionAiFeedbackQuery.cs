using Helix.Application.Features.AiFeedback.DTOs;
using MediatR;

namespace Helix.Application.Features.AiFeedback.Queries.GetSubmissionAiFeedback;

/// <summary>
/// Query to retrieve AI provisional evaluation and feedback for an interactive exercise submission.
/// </summary>
public record GetSubmissionAiFeedbackQuery(long SubmissionId) : IRequest<SubmissionAiFeedbackDto>;

