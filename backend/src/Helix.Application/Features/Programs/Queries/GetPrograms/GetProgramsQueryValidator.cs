using FluentValidation;

namespace Helix.Application.Features.Programs.Queries.GetPrograms;

public class GetProgramsQueryValidator : AbstractValidator<GetProgramsQuery>
{
    public GetProgramsQueryValidator()
    {
        RuleFor(query => query.Status).IsInEnum().When(query => query.Status.HasValue);
        RuleFor(query => query.PageNumber).GreaterThan(0);
        RuleFor(query => query.PageSize).InclusiveBetween(1, 100);
    }
}
