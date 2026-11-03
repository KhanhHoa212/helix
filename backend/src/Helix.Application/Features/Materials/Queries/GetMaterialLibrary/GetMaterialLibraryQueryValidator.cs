using FluentValidation;

namespace Helix.Application.Features.Materials.Queries.GetMaterialLibrary;

public class GetMaterialLibraryQueryValidator : AbstractValidator<GetMaterialLibraryQuery>
{
    public GetMaterialLibraryQueryValidator()
    {
        RuleFor(x => x.FolderId).GreaterThan(0).When(x => x.FolderId.HasValue);
        RuleFor(x => x.FolderPage).GreaterThan(0);
        RuleFor(x => x.FilePage).GreaterThan(0);
        RuleFor(x => x.PageSize).InclusiveBetween(1, 100);
        RuleFor(x => x.Search).MaximumLength(100);
        RuleFor(x => x.Level).IsInEnum().When(x => x.Level.HasValue);
        RuleFor(x => x.FileType).IsInEnum().When(x => x.FileType.HasValue);
    }
}
