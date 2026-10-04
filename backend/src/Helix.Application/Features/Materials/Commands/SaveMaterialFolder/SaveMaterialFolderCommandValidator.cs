using FluentValidation;

namespace Helix.Application.Features.Materials.Commands.SaveMaterialFolder;

public class SaveMaterialFolderCommandValidator : AbstractValidator<SaveMaterialFolderCommand>
{
    public SaveMaterialFolderCommandValidator()
    {
        RuleFor(x => x.Name).NotEmpty().MaximumLength(255)
            .Must(x => x is not null && !x.Any(char.IsControl) && x.Trim() is not ("." or "..")
                && !x.Contains('/') && !x.Contains('\\')
                && MaterialLibraryAccess.NormalizeName(x).Length <= 255);
        RuleFor(x => x.ParentId).GreaterThan(0).When(x => x.ParentId.HasValue);
        RuleFor(x => x.Id).GreaterThan(0).When(x => x.Id.HasValue);
    }
}
