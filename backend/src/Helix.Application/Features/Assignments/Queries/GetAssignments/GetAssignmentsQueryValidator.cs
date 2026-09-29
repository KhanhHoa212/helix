using FluentValidation;

namespace Helix.Application.Features.Assignments.Queries.GetAssignments;

public class GetAssignmentsQueryValidator : AbstractValidator<GetAssignmentsQuery>
{
    public GetAssignmentsQueryValidator()
    {
        RuleFor(query => query.ClassId).GreaterThan(0).When(query => query.ClassId.HasValue);
        RuleFor(query => query.Status).IsInEnum().When(query => query.Status.HasValue);
        RuleFor(query => query.PageNumber).GreaterThan(0);
        RuleFor(query => query.PageSize).InclusiveBetween(1, 100);
        RuleFor(query => query.AssignmentId).GreaterThan(0).When(query => query.AssignmentId.HasValue);
    }
}
