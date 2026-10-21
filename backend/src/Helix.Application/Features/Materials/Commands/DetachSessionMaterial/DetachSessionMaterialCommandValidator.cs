using FluentValidation;

namespace Helix.Application.Features.Materials.Commands.DetachSessionMaterial;

public class DetachSessionMaterialCommandValidator : AbstractValidator<DetachSessionMaterialCommand>
{
    public DetachSessionMaterialCommandValidator()
    {
        RuleFor(command => command.SessionId).GreaterThan(0);
        RuleFor(command => command.MaterialId).GreaterThan(0);
    }
}
