using FluentValidation;

namespace Helix.Application.Features.StudentImports.Commands.ApproveImportBatch;

public class ApproveImportBatchCommandValidator : AbstractValidator<ApproveImportBatchCommand>
{
    public ApproveImportBatchCommandValidator()
    {
        RuleFor(request => request.BatchId).GreaterThan(0);
        RuleFor(request => request.ExpectedUpdatedAt).NotEmpty();
    }
}
