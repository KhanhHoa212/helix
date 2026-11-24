using Helix.Application.Common.Security;
using MediatR;

namespace Helix.Application.Features.Assessments.Commands.DeleteAssessment;

/// <summary>
/// Deletes an assessment nobody has attempted; otherwise archives it so the students' attempts,
/// answers and results are kept (BR-41). <see cref="DeleteAssessmentResult.Archived"/> tells which happened.
/// </summary>
public record DeleteAssessmentCommand(long AssessmentId) : IRequest<DeleteAssessmentResult>, IAuditableCommand
{
    public string AuditAction => "Assessment.Deleted";
    public string AuditEntityType => "Assessment";
    public string AuditEntityId => AssessmentId.ToString();
}

public record DeleteAssessmentResult(bool Archived);
