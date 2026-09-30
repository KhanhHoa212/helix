using FluentValidation;

namespace Helix.Application.Features.StudentImports.Queries.GetImportBatchDetail;

public class GetImportBatchDetailQueryValidator : AbstractValidator<GetImportBatchDetailQuery>
{
    public GetImportBatchDetailQueryValidator() => RuleFor(request => request.BatchId).GreaterThan(0);
}
