using FluentValidation;

namespace Helix.Application.Features.StudentImports.Commands.ReviewImportBatch;

public class ReviewImportBatchCommandValidator : AbstractValidator<ReviewImportBatchCommand>
{
    public ReviewImportBatchCommandValidator()
    {
        RuleFor(x => x.BatchId).GreaterThan(0).WithErrorCode("IMPORT_BATCH_ID");
        RuleFor(x => x.ExpectedUpdatedAt).NotEmpty().WithErrorCode("IMPORT_EXPECTED_UPDATED_AT");
        RuleFor(x => x.RowDecisions)
            .NotNull().WithErrorCode("IMPORT_REVIEW_DECISIONS_REQUIRED")
            .NotEmpty().WithErrorCode("IMPORT_REVIEW_DECISIONS_REQUIRED");
        RuleFor(x => x.DefaultRejectionReason).MaximumLength(500).WithErrorCode("IMPORT_REASON_LONG");

        When(x => x.RowDecisions is not null, () =>
        {
            RuleFor(x => x.RowDecisions)
                .Must(d => d.Select(r => r.RowId).Distinct().Count() == d.Count)
                .WithMessage("Duplicate row IDs in review decisions are not allowed.")
                .WithErrorCode("IMPORT_ROW_DUPLICATE");

            RuleForEach(x => x.RowDecisions).SetValidator(new ReviewImportBatchRowDecisionValidator());
        });
    }
}

public class ReviewImportBatchRowDecisionValidator : AbstractValidator<ReviewImportBatchRowDecision>
{
    public ReviewImportBatchRowDecisionValidator()
    {
        RuleFor(x => x.RowId).GreaterThan(0).WithErrorCode("IMPORT_ROW_ID");
        RuleFor(x => x.RejectionReason).MaximumLength(500).WithErrorCode("IMPORT_REASON_LONG");
    }
}
