using FluentValidation;

namespace Helix.Application.Features.Materials.Commands.DeleteMaterialFolder;

public class DeleteMaterialFolderCommandValidator : AbstractValidator<DeleteMaterialFolderCommand>
{
    public DeleteMaterialFolderCommandValidator() => RuleFor(x => x.FolderId).GreaterThan(0);
}
