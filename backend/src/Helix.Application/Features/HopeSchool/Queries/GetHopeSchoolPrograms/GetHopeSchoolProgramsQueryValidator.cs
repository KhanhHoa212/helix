using FluentValidation;

namespace Helix.Application.Features.HopeSchool.Queries.GetHopeSchoolPrograms;

public class GetHopeSchoolProgramsQueryValidator : AbstractValidator<GetHopeSchoolProgramsQuery>
{
    public GetHopeSchoolProgramsQueryValidator()
    {
        RuleFor(x => x.PageNumber)
            .GreaterThan(0).WithMessage("Page number must be greater than 0.");

        RuleFor(x => x.PageSize)
            .InclusiveBetween(1, 100).WithMessage("Page size must be between 1 and 100.");
    }
}
