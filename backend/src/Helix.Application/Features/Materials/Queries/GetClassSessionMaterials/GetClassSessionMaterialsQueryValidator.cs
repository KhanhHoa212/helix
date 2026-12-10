using FluentValidation;

namespace Helix.Application.Features.Materials.Queries.GetClassSessionMaterials;

public class GetClassSessionMaterialsQueryValidator : AbstractValidator<GetClassSessionMaterialsQuery>
{
    public GetClassSessionMaterialsQueryValidator()
    {
        RuleFor(item => item.ClassId).GreaterThan(0);
    }
}
