using FluentValidation;

namespace Helix.Application.Features.Assignments.Queries.GetAssignmentAttachments;

public class GetAssignmentAttachmentsQueryValidator : AbstractValidator<GetAssignmentAttachmentsQuery>
{
    public GetAssignmentAttachmentsQueryValidator()
    {
        RuleFor(query => query.AssignmentId).GreaterThan(0);
    }
}
