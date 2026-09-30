using FluentValidation;

namespace Helix.Application.Features.Enrollments.Queries.GetClassEnrollments;

public class GetClassEnrollmentsQueryValidator : AbstractValidator<GetClassEnrollmentsQuery>
{
    public GetClassEnrollmentsQueryValidator()
    {
        RuleFor(x => x.ClassId)
            .GreaterThan(0).WithMessage("Class ID must be greater than 0.");

        RuleFor(x => x.PageNumber)
            .GreaterThan(0).WithMessage("Page number must be greater than 0.");

        RuleFor(x => x.PageSize)
            .InclusiveBetween(1, 100).WithMessage("Page size must be between 1 and 100.");
    }
}
