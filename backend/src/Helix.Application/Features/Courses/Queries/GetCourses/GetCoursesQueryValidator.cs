using FluentValidation;

namespace Helix.Application.Features.Courses.Queries.GetCourses;

public class GetCoursesQueryValidator : AbstractValidator<GetCoursesQuery>
{
    public GetCoursesQueryValidator()
    {
        RuleFor(query => query.ProgramId).GreaterThan(0).When(query => query.ProgramId.HasValue);
        RuleFor(query => query.Level).IsInEnum().When(query => query.Level.HasValue);
        RuleFor(query => query.Status).IsInEnum().When(query => query.Status.HasValue);
        RuleFor(query => query.PageNumber).GreaterThan(0);
        RuleFor(query => query.PageSize).InclusiveBetween(1, 100);
    }
}
