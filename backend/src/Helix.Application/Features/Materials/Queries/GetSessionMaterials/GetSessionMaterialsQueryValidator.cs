using FluentValidation;

namespace Helix.Application.Features.Materials.Queries.GetSessionMaterials;

public class GetSessionMaterialsQueryValidator : AbstractValidator<GetSessionMaterialsQuery>
{
    public GetSessionMaterialsQueryValidator()
    {
        RuleFor(query => query.SessionId).GreaterThan(0);
    }
}
