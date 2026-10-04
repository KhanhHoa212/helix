using FluentValidation;

namespace Helix.Application.Features.Materials.Commands.AttachLibraryMaterials;

public class AttachLibraryMaterialsCommandValidator : AbstractValidator<AttachLibraryMaterialsCommand>
{
    public AttachLibraryMaterialsCommandValidator()
    {
        RuleFor(x => x.ClassId).GreaterThan(0);
        RuleFor(x => x.SessionId).GreaterThan(0).When(x => x.SessionId.HasValue);
        RuleFor(x => x.MaterialIds).NotNull().Must(x => x is not null && x.Length <= 100);
        RuleFor(x => x.FolderIds).NotNull().Must(x => x is not null && x.Length <= 100);
        RuleForEach(x => x.MaterialIds).GreaterThan(0);
        RuleForEach(x => x.FolderIds).GreaterThan(0);
        RuleFor(x => x).Must(x => (x.MaterialIds?.Length ?? 0) + (x.FolderIds?.Length ?? 0) > 0);
    }
}
