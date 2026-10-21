using FluentValidation;

namespace Helix.Application.Features.ExerciseTemplates.Queries.GetExerciseTemplates;

public class GetExerciseTemplatesQueryValidator : AbstractValidator<GetExerciseTemplatesQuery>
{
    public GetExerciseTemplatesQueryValidator()
    {
        RuleFor(x => x.PageNumber).GreaterThan(0);
        RuleFor(x => x.PageSize).InclusiveBetween(1, 100);
        RuleFor(x => x.Search).MaximumLength(200);
        RuleFor(x => x.SkillAreaId).GreaterThan(0).When(x => x.SkillAreaId.HasValue);
    }
}
