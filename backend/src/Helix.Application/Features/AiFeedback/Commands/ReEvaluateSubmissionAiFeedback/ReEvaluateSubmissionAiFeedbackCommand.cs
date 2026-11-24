using Helix.Application.Common.Security;
using Helix.Application.Features.AiFeedback.DTOs;
using MediatR;

namespace Helix.Application.Features.AiFeedback.Commands.ReEvaluateSubmissionAiFeedback;

/// <summary>
/// The assigned mentor asks for the AI essay evaluation of a submission to be produced again in
/// again. The language is optional (null means Vietnamese). Only allowed while the feedback has not been released to the student.
/// </summary>
public record ReEvaluateSubmissionAiFeedbackCommand(long SubmissionId, string? Language = null)
    : IRequest<SubmissionAiFeedbackDto>, IAuditableCommand
{
    public string AuditAction => "SubmissionAiFeedback.ReEvaluationRequested";
    public string? AuditEntityType => "Submission";
    public string? AuditEntityId => SubmissionId.ToString(System.Globalization.CultureInfo.InvariantCulture);
}
