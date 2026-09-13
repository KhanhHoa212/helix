using FluentValidation;

namespace Helix.Application.Features.Materials.Commands.DeleteMaterial;

public class DeleteMaterialCommandValidator : AbstractValidator<DeleteMaterialCommand>
{
    public DeleteMaterialCommandValidator()
    {
        RuleFor(command => command.MaterialId).GreaterThan(0);
    }
}
