using FluentValidation;

namespace Helix.Application.Features.Classes.Queries.GetClasses;

public class GetClassesQueryValidator : AbstractValidator<GetClassesQuery>
{
    public GetClassesQueryValidator()
    {
        RuleFor(query => query.CourseId).GreaterThan(0).When(query => query.CourseId.HasValue);
        RuleFor(query => query.ProgramId).GreaterThan(0).When(query => query.ProgramId.HasValue);
        RuleFor(query => query.MentorId).GreaterThan(0).When(query => query.MentorId.HasValue);
        RuleFor(query => query.Status).IsInEnum().When(query => query.Status.HasValue);
        RuleFor(query => query.SetupIssue).IsInEnum().When(query => query.SetupIssue.HasValue);
        RuleFor(query => query.PageNumber).GreaterThan(0);
        RuleFor(query => query.PageSize).InclusiveBetween(1, 100);
    }
}
