using FluentValidation;

namespace Helix.Application.Features.Materials.Queries.GetMaterialAccessUrl;

public class GetMaterialAccessUrlQueryValidator : AbstractValidator<GetMaterialAccessUrlQuery>
{
    public GetMaterialAccessUrlQueryValidator()
    {
        RuleFor(query => query.MaterialId).GreaterThan(0);
    }
}
