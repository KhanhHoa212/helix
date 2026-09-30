using FluentValidation;

namespace Helix.Application.Features.StudentImports.Commands.RejectImportBatch;

public class RejectImportBatchCommandValidator : AbstractValidator<RejectImportBatchCommand>
{
    public RejectImportBatchCommandValidator()
    {
        RuleFor(request => request.BatchId).GreaterThan(0);
        RuleFor(request => request.ExpectedUpdatedAt).NotEmpty();
        RuleFor(request => request.RejectionReason).NotEmpty().MaximumLength(500);
    }
}
