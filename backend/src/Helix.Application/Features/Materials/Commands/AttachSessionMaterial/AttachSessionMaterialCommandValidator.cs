using FluentValidation;

namespace Helix.Application.Features.Materials.Commands.AttachSessionMaterial;

public class AttachSessionMaterialCommandValidator : AbstractValidator<AttachSessionMaterialCommand>
{
    public AttachSessionMaterialCommandValidator()
    {
        RuleFor(command => command.SessionId).GreaterThan(0);
        RuleFor(command => command.MaterialId).GreaterThan(0);
        RuleFor(command => command.DisplayOrder).GreaterThanOrEqualTo((short)0);
    }
}
