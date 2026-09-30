using FluentValidation;

namespace Helix.Application.Features.StudentImports.Queries.GetImportBatches;

public class GetImportBatchesQueryValidator : AbstractValidator<GetImportBatchesQuery>
{
    public GetImportBatchesQueryValidator()
    {
        RuleFor(request => request.PageNumber).GreaterThan(0);
        RuleFor(request => request.PageSize).InclusiveBetween(1, 100);
        RuleFor(request => request.SearchTerm).MaximumLength(255);
        RuleFor(request => request.Status).IsInEnum().When(request => request.Status.HasValue);
    }
}
