using System.ComponentModel.DataAnnotations;
using FluentValidation;
using Helix.Application.Features.Users;

namespace Helix.Application.Features.StudentImports.Commands.SubmitImportBatch;

public class SubmitImportBatchCommandValidator : AbstractValidator<SubmitImportBatchCommand>
{
    public SubmitImportBatchCommandValidator()
    {
        RuleFor(request => request.ClientRequestId).NotEmpty().WithErrorCode("IMPORT_REQUEST_ID");
        RuleFor(request => request.FileName).MaximumLength(255).WithErrorCode("IMPORT_FILENAME_LONG");
        RuleFor(request => request.ClassId)
            .GreaterThan(0)
            .WithMessage("A target class must be selected for student import.")
            .WithErrorCode("IMPORT_CLASS_REQUIRED");

        RuleFor(request => request.Rows).Cascade(CascadeMode.Stop)
            .NotNull().WithErrorCode("IMPORT_LIST_SIZE").NotEmpty().WithErrorCode("IMPORT_LIST_SIZE").Must(rows => rows.Count <= 500)
            .WithMessage("A batch must contain between 1 and 500 student rows.").WithErrorCode("IMPORT_LIST_SIZE");
        When(request => request.Rows is not null, () =>
        {
            RuleForEach(request => request.Rows).NotNull().SetValidator(new SubmitImportBatchRowValidator());
            RuleFor(request => request.Rows)
                .Must(rows => rows.Where(row => row is not null).Select(row => row.SourceRowNumber).Distinct().Count()
                    == rows.Count(row => row is not null))
                .WithMessage("Source row numbers must be unique.").WithErrorCode("IMPORT_ROW_NUMBER");
            RuleFor(request => request.Rows)
                .Must(rows => rows.Where(row => row is not null).Select(row => row.Email?.Trim().ToLowerInvariant())
                    .Distinct(StringComparer.Ordinal).Count() == rows.Count(row => row is not null))
                .WithMessage("Each student email may appear only once in a batch.").WithErrorCode("IMPORT_EMAIL_DUPLICATE");
        });
    }
}

public class SubmitImportBatchRowValidator : AbstractValidator<SubmitImportBatchRow>
{
    public SubmitImportBatchRowValidator()
    {
        RuleFor(row => row.SourceRowNumber).InclusiveBetween(2, 1048576).WithErrorCode("IMPORT_ROW_NUMBER");
        RuleFor(row => row.FullName).NotEmpty().WithErrorCode("IMPORT_NAME_REQUIRED").MaximumLength(150).WithErrorCode("IMPORT_NAME_LONG");
        RuleFor(row => row.Email).Cascade(CascadeMode.Stop).NotEmpty().WithErrorCode("IMPORT_EMAIL_REQUIRED").MaximumLength(150).WithErrorCode("IMPORT_EMAIL_LONG")
            .Must(email => new EmailAddressAttribute().IsValid(email.Trim())).WithMessage("Invalid email format.").WithErrorCode("IMPORT_EMAIL_FORMAT");
        RuleFor(row => row.Phone).MaximumLength(20).WithErrorCode("IMPORT_PHONE_LONG")
            .Must(UserAdminGuards.IsValidPhoneNumber).WithMessage("Invalid phone number format.").WithErrorCode("IMPORT_PHONE_FORMAT");
    }
}
