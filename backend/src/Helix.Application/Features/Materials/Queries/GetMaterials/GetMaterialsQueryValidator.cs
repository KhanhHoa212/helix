using FluentValidation;

namespace Helix.Application.Features.Materials.Queries.GetMaterials;

public class GetMaterialsQueryValidator : AbstractValidator<GetMaterialsQuery>
{
    public GetMaterialsQueryValidator()
    {
        RuleFor(query => query.ClassId).GreaterThan(0);
        RuleFor(query => query.PageNumber).GreaterThan(0);
        RuleFor(query => query.PageSize).InclusiveBetween(1, 100);
        RuleFor(query => query.Search).MaximumLength(255);
        RuleFor(query => query.SkillAreaId).GreaterThan(0).When(query => query.SkillAreaId.HasValue);
    }
}
