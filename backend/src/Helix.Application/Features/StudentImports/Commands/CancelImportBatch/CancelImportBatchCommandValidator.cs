using FluentValidation;

namespace Helix.Application.Features.StudentImports.Commands.CancelImportBatch;

public class CancelImportBatchCommandValidator : AbstractValidator<CancelImportBatchCommand>
{
    public CancelImportBatchCommandValidator()
    {
        RuleFor(request => request.BatchId).GreaterThan(0);
        RuleFor(request => request.ExpectedUpdatedAt).NotEmpty();
    }
}
