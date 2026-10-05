using FluentValidation;

namespace Helix.Application.Features.Materials.Commands.DetachClassMaterial;

public class DetachClassMaterialCommandValidator : AbstractValidator<DetachClassMaterialCommand>
{
    public DetachClassMaterialCommandValidator()
    {
        RuleFor(x => x.ClassId).GreaterThan(0);
        RuleFor(x => x.MaterialId).GreaterThan(0);
    }
}
