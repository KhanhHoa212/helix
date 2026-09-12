using FluentValidation;

namespace Helix.Application.Features.Assignments.Queries.GetAssignmentAttachmentAccess;

public class GetAssignmentAttachmentAccessQueryValidator : AbstractValidator<GetAssignmentAttachmentAccessQuery>
{
    public GetAssignmentAttachmentAccessQueryValidator()
    {
        RuleFor(query => query.AssignmentId).GreaterThan(0);
        RuleFor(query => query.AttachmentId).GreaterThan(0);
    }
}
